//! #43/#49/#50/#69 integration tests against local mock provider servers.
//! Webhook fixtures are signed with real HMAC-SHA256 exactly as Stripe /
//! Paddle / the generic VietQR webhook sign them; no live provider or
//! real credential is involved.

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use axum::body::Body;
use axum::extract::State;
use axum::http::{header, HeaderMap, Method, Request, StatusCode};
use axum::routing::{get, post};
use axum::{Json, Router};
use chrono::Utc;
use diffviet_server::config::Config;
use diffviet_server::modules::billing::crc16_ccitt;
use diffviet_server::security::{hmac_sha256_hex, pkce_challenge};
use diffviet_server::{build_app, AppState};
use serde_json::{json, Value};
use tower::ServiceExt;

struct TestApp {
    app: Router,
}

fn test_app_with(mutate: impl FnOnce(&mut Config)) -> TestApp {
    let mut config = Config::for_test();
    mutate(&mut config);
    TestApp {
        app: build_app(AppState::in_memory(config)),
    }
}

async fn req(
    app: &Router,
    method: Method,
    uri: &str,
    body: Option<Value>,
    headers: &[(&str, String)],
) -> (StatusCode, HeaderMap, Value) {
    let raw = body.map(|v| v.to_string());
    req_raw(app, method, uri, raw, headers).await
}

async fn req_raw(
    app: &Router,
    method: Method,
    uri: &str,
    body: Option<String>,
    headers: &[(&str, String)],
) -> (StatusCode, HeaderMap, Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    if body.is_some() {
        builder = builder.header(header::CONTENT_TYPE, "application/json");
    }
    for (name, value) in headers {
        builder = builder.header(*name, value);
    }
    let request = builder.body(Body::from(body.unwrap_or_default())).unwrap();
    let response = app.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let headers = response.headers().clone();
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    let value: Value = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap_or(Value::Null)
    };
    (status, headers, value)
}

fn cookie_pair(headers: &HeaderMap, name: &str) -> String {
    for value in headers.get_all(header::SET_COOKIE) {
        let text = value.to_str().unwrap();
        if let Some(rest) = text.strip_prefix(&format!("{name}=")) {
            return format!("{name}={}", rest.split(';').next().unwrap_or_default());
        }
    }
    panic!("cookie {name} not set");
}

async fn bearer(app: &Router, email: &str) -> Vec<(&'static str, String)> {
    let (status, _, body) = req(
        app,
        Method::POST,
        "/api/v1/auth/register",
        Some(json!({ "email": email, "password": "correct-horse-10" })),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "register: {body}");
    let token = body["devVerificationToken"].as_str().unwrap().to_string();
    let (status, _, _) = req(
        app,
        Method::POST,
        "/api/v1/auth/verify-email",
        Some(json!({ "token": token })),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let (status, _, body) = req(
        app,
        Method::POST,
        "/api/v1/auth/login",
        Some(json!({ "email": email, "password": "correct-horse-10" })),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::OK, "login: {body}");
    vec![(
        "authorization",
        format!("Bearer {}", body["accessToken"].as_str().unwrap()),
    )]
}

/// Spawn a mock provider HTTP server on an ephemeral localhost port.
async fn mock_server(router: Router) -> String {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        axum::serve(listener, router).await.unwrap();
    });
    format!("http://{addr}")
}

fn query_param(url: &str, key: &str) -> String {
    url.split('?')
        .nth(1)
        .unwrap_or_default()
        .split('&')
        .filter_map(|pair| pair.split_once('='))
        .find(|(k, _)| *k == key)
        .map(|(_, v)| v.to_string())
        .unwrap_or_default()
}

// ---- #43 OAuth ---------------------------------------------------------------

#[derive(Clone, Default)]
struct OAuthMock {
    token_form: Arc<Mutex<String>>,
    verified: bool,
}

async fn oauth_mock(verified: bool) -> (String, OAuthMock) {
    let state = OAuthMock {
        verified,
        ..Default::default()
    };
    let router = Router::new()
        .route(
            "/token",
            post(|State(s): State<OAuthMock>, body: String| async move {
                *s.token_form.lock().unwrap() = body;
                Json(json!({ "access_token": "mock-access-token", "token_type": "Bearer" }))
            }),
        )
        .route(
            "/userinfo",
            get(|State(s): State<OAuthMock>| async move {
                Json(json!({
                    "sub": "google-sub-1",
                    "email": "oauth.user@example.com",
                    "email_verified": s.verified,
                    "name": "OAuth User",
                }))
            }),
        )
        .route(
            "/user",
            get(|| async { Json(json!({ "id": 4242, "login": "ghuser", "email": null })) }),
        )
        .route(
            "/user/emails",
            get(|State(s): State<OAuthMock>| async move {
                Json(json!([
                    { "email": "gh.user@example.com", "primary": true, "verified": s.verified }
                ]))
            }),
        )
        .with_state(state.clone());
    (mock_server(router).await, state)
}

fn configure_oauth(config: &mut Config, base: &str) {
    config.oauth_google.client_id = Some("google-client".into());
    config.oauth_google.client_secret = Some("google-secret".into());
    config.oauth_google.redirect_uri =
        Some("http://localhost:8080/api/v1/auth/oauth/callback?provider=google".into());
    config.oauth_google.token_url = format!("{base}/token");
    config.oauth_google.userinfo_url = format!("{base}/userinfo");
    config.oauth_github.client_id = Some("github-client".into());
    config.oauth_github.client_secret = Some("github-secret".into());
    config.oauth_github.redirect_uri =
        Some("http://localhost:8080/api/v1/auth/oauth/callback?provider=github".into());
    config.oauth_github.token_url = format!("{base}/token");
    config.oauth_github.userinfo_url = format!("{base}/user");
}

async fn oauth_roundtrip(t: &TestApp, provider: &str) -> (StatusCode, HeaderMap, Value, String) {
    let (status, headers, _) = req(
        &t.app,
        Method::GET,
        &format!("/api/v1/auth/oauth/{provider}/start"),
        None,
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::FOUND);
    let location = headers["location"].to_str().unwrap().to_string();
    assert!(
        location.contains("code_challenge="),
        "PKCE challenge: {location}"
    );
    assert!(location.contains("code_challenge_method=S256"));
    let state_param = query_param(&location, "state");
    assert!(!state_param.is_empty());
    let cookies = format!(
        "{}; {}",
        cookie_pair(&headers, "dv_oauth_state"),
        cookie_pair(&headers, "dv_oauth_pkce")
    );
    let (status, headers, body) = req(
        &t.app,
        Method::GET,
        &format!(
            "/api/v1/auth/oauth/callback?provider={provider}&code=mock-code&state={state_param}"
        ),
        None,
        &[("cookie", cookies)],
    )
    .await;
    (status, headers, body, location)
}

#[tokio::test]
async fn oauth_google_full_flow_with_pkce_and_session() {
    let (base, mock) = oauth_mock(true).await;
    let t = test_app_with(|c| configure_oauth(c, &base));

    let (status, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/auth/oauth/providers",
        None,
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["providers"][0]["configured"], true);
    assert_eq!(body["providers"][1]["configured"], true);

    let (status, headers, body, location) = oauth_roundtrip(&t, "google").await;
    assert_eq!(status, StatusCode::OK, "callback: {body}");
    assert_eq!(body["account"]["email"], "oauth.user@example.com");
    assert_eq!(body["account"]["emailVerified"], true);
    assert!(body["accessToken"].is_string());
    let _ = cookie_pair(&headers, "dv_access");
    let account_id = body["account"]["id"].clone();

    // Token exchange carried the PKCE verifier matching the challenge.
    let form = mock.token_form.lock().unwrap().clone();
    let verifier = form
        .split('&')
        .find_map(|pair| pair.strip_prefix("code_verifier="))
        .unwrap_or_default()
        .to_string();
    assert!(!verifier.is_empty(), "code_verifier sent: {form}");
    assert_eq!(
        pkce_challenge(&verifier),
        query_param(&location, "code_challenge")
    );
    assert!(form.contains("grant_type=authorization_code"));

    // Second sign-in resolves to the same account via provider+subject.
    let (status, _, body, _) = oauth_roundtrip(&t, "google").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["account"]["id"], account_id);
}

#[tokio::test]
async fn oauth_github_verified_email_from_emails_endpoint() {
    let (base, _mock) = oauth_mock(true).await;
    let t = test_app_with(|c| configure_oauth(c, &base));
    let (status, _, body, _) = oauth_roundtrip(&t, "github").await;
    assert_eq!(status, StatusCode::OK, "callback: {body}");
    assert_eq!(body["account"]["email"], "gh.user@example.com");
}

#[tokio::test]
async fn oauth_unverified_email_never_creates_or_links() {
    let (base, _mock) = oauth_mock(false).await;
    let t = test_app_with(|c| configure_oauth(c, &base));
    for provider in ["google", "github"] {
        let (status, _, body, _) = oauth_roundtrip(&t, provider).await;
        assert_eq!(status, StatusCode::FORBIDDEN, "{provider}: {body}");
        assert_eq!(body["error"]["code"], "oauth_email_not_verified");
    }
}

#[tokio::test]
async fn oauth_state_mismatch_and_missing_pkce_rejected() {
    let (base, _mock) = oauth_mock(true).await;
    let t = test_app_with(|c| configure_oauth(c, &base));
    let (_, headers, _) = req(
        &t.app,
        Method::GET,
        "/api/v1/auth/oauth/google/start",
        None,
        &[],
    )
    .await;
    let state_cookie = cookie_pair(&headers, "dv_oauth_state");
    let pkce_cookie = cookie_pair(&headers, "dv_oauth_pkce");
    // Wrong state.
    let (status, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/auth/oauth/callback?provider=google&code=x&state=wrong",
        None,
        &[("cookie", format!("{state_cookie}; {pkce_cookie}"))],
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"]["code"], "oauth_failed");
    // Cross-provider state reuse.
    let state_value = state_cookie.split('=').nth(1).unwrap().to_string();
    let raw_state = state_value.split('.').nth(1).unwrap().to_string();
    let (status, _, _) = req(
        &t.app,
        Method::GET,
        &format!("/api/v1/auth/oauth/callback?provider=github&code=x&state={raw_state}"),
        None,
        &[("cookie", format!("{state_cookie}; {pkce_cookie}"))],
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    // Missing PKCE cookie.
    let (status, _, _) = req(
        &t.app,
        Method::GET,
        &format!("/api/v1/auth/oauth/callback?provider=google&code=x&state={raw_state}"),
        None,
        &[("cookie", state_cookie)],
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}

// ---- #49/#50 billing ----------------------------------------------------------

#[tokio::test]
async fn billing_plans_assumed_prices_providers_off_by_default() {
    let t = test_app_with(|_| {});
    let (status, _, body) = req(&t.app, Method::GET, "/api/v1/billing/plans", None, &[]).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["priceStatus"], "assumed_configurable_not_final");
    assert_eq!(body["providers"].as_array().map(|a| a.len()), Some(0));
    let pro = &body["plans"][1];
    assert_eq!(pro["priceVnd"], 79_000);
    assert_eq!(pro["priceUsdCents"], 500);
    // Checkout with an unconfigured provider is refused, not faked.
    let auth = bearer(&t.app, "plans@example.com").await;
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/billing/checkout",
        Some(json!({ "plan": "pro", "provider": "stripe" })),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["error"]["code"], "billing_not_configured");
}

fn stripe_signature(secret: &str, timestamp: i64, body: &str) -> String {
    let signed = format!("{timestamp}.{body}");
    format!(
        "t={timestamp},v1={}",
        hmac_sha256_hex(secret.as_bytes(), signed.as_bytes())
    )
}

#[tokio::test]
async fn stripe_checkout_signed_webhook_renewal_and_cancel() {
    let captured: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
    let cap = captured.clone();
    let router = Router::new()
        .route(
            "/v1/checkout/sessions",
            post(move |body: String| {
                let cap = cap.clone();
                async move {
                    cap.lock().unwrap().push(body);
                    Json(json!({ "id": "cs_test_1", "url": "https://checkout.stripe.example/cs_test_1" }))
                }
            }),
        )
        .route(
            "/v1/subscriptions/{id}",
            post(|| async { Json(json!({ "id": "sub_1", "cancel_at_period_end": true })) }),
        );
    let base = mock_server(router).await;
    let t = test_app_with(|c| {
        c.billing.stripe_secret_key = Some("sk_test_mock".into());
        c.billing.stripe_webhook_secret = Some("whsec_mock".into());
        c.billing.stripe_api_base = base.clone();
    });
    let auth = bearer(&t.app, "stripe@example.com").await;
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/billing/checkout",
        Some(json!({ "plan": "pro", "provider": "stripe" })),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "checkout: {body}");
    assert_eq!(
        body["checkoutUrl"],
        "https://checkout.stripe.example/cs_test_1"
    );
    assert_eq!(body["amount"], 500);
    assert_eq!(body["currency"], "USD");
    let checkout_id = body["id"].as_str().unwrap().to_string();
    let form = captured.lock().unwrap()[0].clone();
    assert!(form.contains("unit_amount"), "price_data sent: {form}");
    assert!(form.contains("500"), "configured price sent: {form}");
    assert!(form.contains("mode=subscription"));

    // Client must not self-confirm a real checkout.
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        &format!("/api/v1/billing/checkout/{checkout_id}/confirm"),
        None,
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"]["code"], "checkout_confirm_not_allowed");

    let completed = json!({
        "id": "evt_1", "type": "checkout.session.completed",
        "data": { "object": {
            "id": "cs_test_1", "subscription": "sub_1",
            "metadata": { "checkout_id": checkout_id }
        } }
    })
    .to_string();
    // Bad signature and stale timestamp are rejected before processing.
    for header_value in [
        stripe_signature("wrong-secret", Utc::now().timestamp(), &completed),
        stripe_signature("whsec_mock", Utc::now().timestamp() - 3600, &completed),
    ] {
        let (status, _, body) = req_raw(
            &t.app,
            Method::POST,
            "/api/v1/billing/webhook/stripe",
            Some(completed.clone()),
            &[("stripe-signature", header_value)],
        )
        .await;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "sig: {body}");
        assert_eq!(body["error"]["code"], "webhook_signature_invalid");
    }
    let signature = stripe_signature("whsec_mock", Utc::now().timestamp(), &completed);
    let (status, _, body) = req_raw(
        &t.app,
        Method::POST,
        "/api/v1/billing/webhook/stripe",
        Some(completed.clone()),
        &[("stripe-signature", signature.clone())],
    )
    .await;
    assert_eq!(status, StatusCode::OK, "webhook: {body}");
    assert_eq!(body["processed"], true);
    // Replay: same event id is a duplicate, no second receipt.
    let (status, _, body) = req_raw(
        &t.app,
        Method::POST,
        "/api/v1/billing/webhook/stripe",
        Some(completed),
        &[("stripe-signature", signature)],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["duplicate"], true);

    let (status, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/billing/subscription",
        None,
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["subscription"]["plan"], "pro");
    assert_eq!(body["subscription"]["provider"], "stripe");
    let (_, _, body) = req(&t.app, Method::GET, "/api/v1/billing/receipts", None, &auth).await;
    assert_eq!(body["receipts"].as_array().map(|a| a.len()), Some(1));
    assert_eq!(body["receipts"][0]["amount"], 500);

    // Renewal invoice extends + receipts idempotently.
    let invoice = json!({
        "id": "evt_2", "type": "invoice.paid",
        "data": { "object": {
            "id": "in_1", "subscription": "sub_1",
            "amount_paid": 500, "currency": "usd"
        } }
    })
    .to_string();
    let signature = stripe_signature("whsec_mock", Utc::now().timestamp(), &invoice);
    let (status, _, _) = req_raw(
        &t.app,
        Method::POST,
        "/api/v1/billing/webhook/stripe",
        Some(invoice),
        &[("stripe-signature", signature)],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let (_, _, body) = req(&t.app, Method::GET, "/api/v1/billing/receipts", None, &auth).await;
    assert_eq!(body["receipts"].as_array().map(|a| a.len()), Some(2));

    // Cancel goes through the provider, access runs to period end.
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/billing/subscription/cancel",
        None,
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::OK, "cancel: {body}");
    assert_eq!(body["subscription"]["cancelAtPeriodEnd"], true);
    assert_eq!(body["subscription"]["plan"], "pro");

    // Subscription deleted at period end drops to free.
    let deleted = json!({
        "id": "evt_3", "type": "customer.subscription.deleted",
        "data": { "object": { "id": "sub_1" } }
    })
    .to_string();
    let signature = stripe_signature("whsec_mock", Utc::now().timestamp(), &deleted);
    let (status, _, _) = req_raw(
        &t.app,
        Method::POST,
        "/api/v1/billing/webhook/stripe",
        Some(deleted),
        &[("stripe-signature", signature)],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let (_, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/billing/subscription",
        None,
        &auth,
    )
    .await;
    assert_eq!(body["subscription"]["plan"], "free");
    assert_eq!(body["subscription"]["status"], "canceled");
}

fn paddle_signature(secret: &str, timestamp: i64, body: &str) -> String {
    let signed = format!("{timestamp}:{body}");
    format!(
        "ts={timestamp};h1={}",
        hmac_sha256_hex(secret.as_bytes(), signed.as_bytes())
    )
}

#[tokio::test]
async fn paddle_checkout_signed_webhook_and_cancel_event() {
    let router = Router::new()
        .route(
            "/transactions",
            post(|| async {
                Json(json!({ "data": {
                    "id": "txn_1",
                    "checkout": { "url": "https://checkout.paddle.example/txn_1" }
                } }))
            }),
        )
        .route(
            "/subscriptions/{id}/cancel",
            post(|| async { Json(json!({ "data": { "id": "sub_p1" } })) }),
        );
    let base = mock_server(router).await;
    let t = test_app_with(|c| {
        c.billing.paddle_api_key = Some("pdl_mock".into());
        c.billing.paddle_webhook_secret = Some("pdl_whsec_mock".into());
        c.billing.paddle_api_base = base.clone();
        c.billing.paddle_price_pro_id = Some("pri_pro".into());
        c.billing.paddle_price_team_id = Some("pri_team".into());
    });
    let auth = bearer(&t.app, "paddle@example.com").await;
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/billing/checkout",
        Some(json!({ "plan": "team", "provider": "paddle" })),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "checkout: {body}");
    assert_eq!(body["checkoutUrl"], "https://checkout.paddle.example/txn_1");
    let checkout_id = body["id"].as_str().unwrap().to_string();

    let completed = json!({
        "event_id": "evt_p1", "event_type": "transaction.completed",
        "data": {
            "id": "txn_1", "subscription_id": "sub_p1",
            "custom_data": { "checkout_id": checkout_id, "plan": "team" }
        }
    })
    .to_string();
    let (status, _, _) = req_raw(
        &t.app,
        Method::POST,
        "/api/v1/billing/webhook/paddle",
        Some(completed.clone()),
        &[(
            "paddle-signature",
            paddle_signature("wrong", Utc::now().timestamp(), &completed),
        )],
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    let signature = paddle_signature("pdl_whsec_mock", Utc::now().timestamp(), &completed);
    let (status, _, body) = req_raw(
        &t.app,
        Method::POST,
        "/api/v1/billing/webhook/paddle",
        Some(completed.clone()),
        &[("paddle-signature", signature.clone())],
    )
    .await;
    assert_eq!(status, StatusCode::OK, "webhook: {body}");
    let (status, _, body) = req_raw(
        &t.app,
        Method::POST,
        "/api/v1/billing/webhook/paddle",
        Some(completed),
        &[("paddle-signature", signature)],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["duplicate"], true);
    let (_, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/billing/subscription",
        None,
        &auth,
    )
    .await;
    assert_eq!(body["subscription"]["plan"], "team");
    let (_, _, body) = req(&t.app, Method::GET, "/api/v1/billing/receipts", None, &auth).await;
    assert_eq!(body["receipts"].as_array().map(|a| a.len()), Some(1));
    assert_eq!(body["receipts"][0]["amount"], 1000);

    let canceled = json!({
        "event_id": "evt_p2", "event_type": "subscription.canceled",
        "data": { "id": "sub_p1" }
    })
    .to_string();
    let signature = paddle_signature("pdl_whsec_mock", Utc::now().timestamp(), &canceled);
    let (status, _, _) = req_raw(
        &t.app,
        Method::POST,
        "/api/v1/billing/webhook/paddle",
        Some(canceled),
        &[("paddle-signature", signature)],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let (_, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/billing/subscription",
        None,
        &auth,
    )
    .await;
    assert_eq!(body["subscription"]["plan"], "free");
}

#[tokio::test]
async fn vietqr_checkout_admin_and_signed_webhook_confirm() {
    let t = test_app_with(|c| {
        c.billing.vietqr_bank_bin = Some("970422".into());
        c.billing.vietqr_account_no = Some("0123456789".into());
        c.billing.vietqr_account_name = Some("DIFFVIET".into());
        c.billing.vietqr_webhook_secret = Some("vietqr-secret".into());
        c.billing.admin_token = Some("admin-secret".into());
    });
    let auth = bearer(&t.app, "vietqr@example.com").await;
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/billing/checkout",
        Some(json!({ "plan": "pro", "provider": "vietqr" })),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "checkout: {body}");
    assert_eq!(body["amount"], 79_000);
    assert_eq!(body["currency"], "VND");
    let payment_ref = body["paymentRef"].as_str().unwrap().to_string();
    assert!(payment_ref.starts_with("DV") && payment_ref.len() == 18);
    let payload = body["vietqr"]["qrPayload"].as_str().unwrap().to_string();
    assert!(
        payload.contains(&payment_ref),
        "content embedded: {payload}"
    );
    assert!(payload.contains("970422"));
    assert!(payload.contains("540579000"));
    let (payload_body, crc) = payload.split_at(payload.len() - 4);
    assert_eq!(crc16_ccitt(payload_body), crc);

    // Wrong amount / wrong admin token never activate.
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/billing/vietqr/confirm",
        Some(json!({ "paymentRef": payment_ref, "amount": 1000 })),
        &[("x-admin-token", "admin-secret".to_string())],
    )
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["code"], "payment_amount_mismatch");
    let (status, _, _) = req(
        &t.app,
        Method::POST,
        "/api/v1/billing/vietqr/confirm",
        Some(json!({ "paymentRef": payment_ref, "amount": 79_000 })),
        &[("x-admin-token", "wrong".to_string())],
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/billing/vietqr/confirm",
        Some(json!({ "paymentRef": payment_ref, "amount": 79_000 })),
        &[("x-admin-token", "admin-secret".to_string())],
    )
    .await;
    assert_eq!(status, StatusCode::OK, "admin confirm: {body}");
    assert_eq!(body["subscription"]["plan"], "pro");
    assert_eq!(body["receipt"]["amount"], 79_000);
    assert_eq!(body["receipt"]["currency"], "VND");

    // Upgrade to team via the generic HMAC-signed webhook.
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/billing/checkout",
        Some(json!({ "plan": "team", "provider": "vietqr" })),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let payment_ref2 = body["paymentRef"].as_str().unwrap().to_string();
    assert_ne!(
        payment_ref, payment_ref2,
        "reconciliation content is unique"
    );
    let webhook_body = json!({
        "eventId": "bank-txn-1", "paymentRef": payment_ref2, "amount": 119_000
    })
    .to_string();
    let bad = format!(
        "sha256={}",
        hmac_sha256_hex(b"wrong", webhook_body.as_bytes())
    );
    let (status, _, _) = req_raw(
        &t.app,
        Method::POST,
        "/api/v1/billing/webhook/vietqr",
        Some(webhook_body.clone()),
        &[("x-diffviet-signature", bad)],
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    let good = format!(
        "sha256={}",
        hmac_sha256_hex(b"vietqr-secret", webhook_body.as_bytes())
    );
    let (status, _, body) = req_raw(
        &t.app,
        Method::POST,
        "/api/v1/billing/webhook/vietqr",
        Some(webhook_body.clone()),
        &[("x-diffviet-signature", good.clone())],
    )
    .await;
    assert_eq!(status, StatusCode::OK, "webhook: {body}");
    assert_eq!(body["processed"], true);
    let (status, _, body) = req_raw(
        &t.app,
        Method::POST,
        "/api/v1/billing/webhook/vietqr",
        Some(webhook_body),
        &[("x-diffviet-signature", good)],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["duplicate"], true);
    let (_, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/billing/subscription",
        None,
        &auth,
    )
    .await;
    assert_eq!(body["subscription"]["plan"], "team");
    let (_, _, body) = req(&t.app, Method::GET, "/api/v1/billing/receipts", None, &auth).await;
    assert_eq!(body["receipts"].as_array().map(|a| a.len()), Some(2));
}

// ---- #69 AI -------------------------------------------------------------------

fn ai_payload(consent: Option<bool>) -> Value {
    json!({
        "consent": consent,
        "locale": "vi",
        "leftName": "a.txt",
        "rightName": "b.txt",
        "stats": { "added": 2, "removed": 1, "changed": 0, "unchanged": 5, "hunks": 1 },
        "sampleLines": ["+hello", "-world"]
    })
}

#[tokio::test]
async fn ai_openai_compatible_consent_gate_and_caps() {
    let calls = Arc::new(AtomicUsize::new(0));
    let counter = calls.clone();
    let captured: Arc<Mutex<String>> = Arc::new(Mutex::new(String::new()));
    let cap = captured.clone();
    let router = Router::new().route(
        "/v1/chat/completions",
        post(move |headers: HeaderMap, body: String| {
            let counter = counter.clone();
            let cap = cap.clone();
            async move {
                counter.fetch_add(1, Ordering::SeqCst);
                *cap.lock().unwrap() = format!(
                    "{} {}",
                    headers
                        .get(header::AUTHORIZATION)
                        .and_then(|v| v.to_str().ok())
                        .unwrap_or_default(),
                    body
                );
                Json(json!({ "choices": [{ "message": { "content": "Tóm tắt mock." } }] }))
            }
        }),
    );
    let base = mock_server(router).await;
    let t = test_app_with(|c| {
        c.ai.provider = Some("openai".into());
        c.ai.api_key = Some("sk-mock".into());
        c.ai.model = Some("mock-model".into());
        c.ai.base_url = format!("{base}/v1");
    });
    let (status, _, body) = req(&t.app, Method::GET, "/api/v1/ai/status", None, &[]).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["enabled"], true);
    assert_eq!(body["provider"], "openai");
    assert_eq!(body["requiresConsent"], true);

    let auth = bearer(&t.app, "ai@example.com").await;
    // Missing consent: 403 and the provider is never called.
    for consent in [None, Some(false)] {
        let (status, _, body) = req(
            &t.app,
            Method::POST,
            "/api/v1/ai/summarize",
            Some(ai_payload(consent)),
            &auth,
        )
        .await;
        assert_eq!(status, StatusCode::FORBIDDEN, "consent {consent:?}: {body}");
        assert_eq!(body["error"]["code"], "ai_consent_required");
    }
    assert_eq!(
        calls.load(Ordering::SeqCst),
        0,
        "provider untouched without consent"
    );

    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/ai/summarize",
        Some(ai_payload(Some(true))),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::OK, "summarize: {body}");
    assert_eq!(body["summary"], "Tóm tắt mock.");
    assert_eq!(calls.load(Ordering::SeqCst), 1);
    let captured = captured.lock().unwrap().clone();
    assert!(captured.starts_with("Bearer sk-mock"));
    assert!(captured.contains("mock-model"));

    // Caps: too many lines / oversized line are refused before any call.
    let mut big = ai_payload(Some(true));
    big["sampleLines"] = json!(vec!["x".to_string(); 81]);
    let (status, _, _) = req(
        &t.app,
        Method::POST,
        "/api/v1/ai/summarize",
        Some(big),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    let mut big = ai_payload(Some(true));
    big["sampleLines"] = json!(["x".repeat(501)]);
    let (status, _, _) = req(
        &t.app,
        Method::POST,
        "/api/v1/ai/summarize",
        Some(big),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(calls.load(Ordering::SeqCst), 1);
}

#[tokio::test]
async fn ai_gemini_and_disabled_by_default() {
    // Disabled: status off, summarize 503 (after auth).
    let t = test_app_with(|_| {});
    let (_, _, body) = req(&t.app, Method::GET, "/api/v1/ai/status", None, &[]).await;
    assert_eq!(body["enabled"], false);
    let auth = bearer(&t.app, "ai-off@example.com").await;
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/ai/summarize",
        Some(ai_payload(Some(true))),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["error"]["code"], "ai_not_configured");

    let seen_key: Arc<Mutex<String>> = Arc::new(Mutex::new(String::new()));
    let key_cap = seen_key.clone();
    let router = Router::new().route(
        "/v1beta/models/{rest}",
        post(move |headers: HeaderMap| {
            let key_cap = key_cap.clone();
            async move {
                *key_cap.lock().unwrap() = headers
                    .get("x-goog-api-key")
                    .and_then(|v| v.to_str().ok())
                    .unwrap_or_default()
                    .to_string();
                Json(json!({
                    "candidates": [{ "content": { "parts": [{ "text": "Gemini mock summary." }] } }]
                }))
            }
        }),
    );
    let base = mock_server(router).await;
    let t = test_app_with(|c| {
        c.ai.provider = Some("gemini".into());
        c.ai.api_key = Some("gemini-mock-key".into());
        c.ai.model = Some("gemini-mock".into());
        c.ai.base_url = format!("{base}/v1beta");
    });
    let auth = bearer(&t.app, "ai-gemini@example.com").await;
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/ai/summarize",
        Some(ai_payload(Some(true))),
        &auth,
    )
    .await;
    assert_eq!(status, StatusCode::OK, "gemini: {body}");
    assert_eq!(body["summary"], "Gemini mock summary.");
    assert_eq!(seen_key.lock().unwrap().as_str(), "gemini-mock-key");
}
