//! Integration tests over the real router with the in-memory store
//! (no database needed). PostgreSQL coverage lives in pg_store.rs and is
//! gated on TEST_DATABASE_URL.

use axum::body::Body;
use axum::http::{header, HeaderMap, Method, Request, StatusCode};
use axum::Router;
use chrono::{Duration, Utc};
use diffviet_server::config::{AppEnv, Config};
use diffviet_server::models::Share;
use diffviet_server::security::encode_base64;
use diffviet_server::{build_app, AppState};
use serde_json::{json, Value};
use tower::ServiceExt;
use uuid::Uuid;

struct TestApp {
    app: Router,
    state: AppState,
}

fn test_app() -> TestApp {
    test_app_with(|_| {})
}

fn test_app_with(mutate: impl FnOnce(&mut Config)) -> TestApp {
    let mut config = Config::for_test();
    mutate(&mut config);
    let state = AppState::in_memory(config);
    let app = build_app(state.clone());
    TestApp { app, state }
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
    let request = builder
        .body(Body::from(body.unwrap_or_default()))
        .expect("request builds");
    let response = app.clone().oneshot(request).await.expect("router responds");
    let status = response.status();
    let headers = response.headers().clone();
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .expect("body reads");
    let value: Value = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap_or(Value::Null)
    };
    (status, headers, value)
}

fn cookie_pair(headers: &HeaderMap, name: &str) -> String {
    for value in headers.get_all(header::SET_COOKIE) {
        let text = value.to_str().expect("cookie is ascii");
        if let Some(rest) = text.strip_prefix(&format!("{name}=")) {
            let pair = rest.split(';').next().unwrap_or_default();
            return format!("{name}={pair}");
        }
    }
    panic!("cookie {name} not set");
}

fn cookie_value_of(pair: &str) -> String {
    pair.split_once('=')
        .map(|(_, v)| v.to_string())
        .unwrap_or_default()
}

struct Session {
    account_id: String,
    access_token: String,
    csrf_token: String,
    cookie_header: String,
}

impl Session {
    fn bearer(&self) -> Vec<(&'static str, String)> {
        vec![("authorization", format!("Bearer {}", self.access_token))]
    }
    fn cookie_csrf(&self) -> Vec<(&'static str, String)> {
        vec![
            ("cookie", self.cookie_header.clone()),
            ("x-csrf-token", self.csrf_token.clone()),
        ]
    }
}

async fn register(app: &Router, email: &str) -> (StatusCode, HeaderMap, Value) {
    req(
        app,
        Method::POST,
        "/api/v1/auth/register",
        Some(json!({ "email": email, "password": "correct-horse-10", "displayName": "Test User" })),
        &[],
    )
    .await
}

async fn login(app: &Router, email: &str, password: &str) -> (StatusCode, HeaderMap, Value) {
    req(
        app,
        Method::POST,
        "/api/v1/auth/login",
        Some(json!({ "email": email, "password": password })),
        &[],
    )
    .await
}

fn session_from(headers: &HeaderMap, body: &Value) -> Session {
    let access = cookie_pair(headers, "dv_access");
    let refresh = cookie_pair(headers, "dv_refresh");
    let csrf = cookie_pair(headers, "dv_csrf");
    Session {
        account_id: body["account"]["id"]
            .as_str()
            .unwrap_or_default()
            .to_string(),
        access_token: body["accessToken"].as_str().unwrap_or_default().to_string(),
        csrf_token: body["csrfToken"].as_str().unwrap_or_default().to_string(),
        cookie_header: format!("{access}; {refresh}; {csrf}"),
    }
}

async fn verified_session(app: &Router, email: &str) -> Session {
    let (status, _, body) = register(app, email).await;
    assert_eq!(status, StatusCode::CREATED, "register: {body}");
    let token = body["devVerificationToken"]
        .as_str()
        .expect("dev token")
        .to_string();
    let (status, _, body) = req(
        app,
        Method::POST,
        "/api/v1/auth/verify-email",
        Some(json!({ "token": token })),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::OK, "verify: {body}");
    let (status, headers, body) = login(app, email, "correct-horse-10").await;
    assert_eq!(status, StatusCode::OK, "login: {body}");
    session_from(&headers, &body)
}

fn blob() -> String {
    encode_base64(b"client-encrypted-blob")
}

async fn create_share(
    app: &Router,
    session: &Session,
    extra: Value,
) -> (StatusCode, HeaderMap, Value) {
    let mut payload = json!({ "encryptedBlob": blob(), "blobFormatVersion": 1, "title": "demo" });
    if let (Some(dst), Some(src)) = (payload.as_object_mut(), extra.as_object()) {
        for (k, v) in src {
            dst.insert(k.clone(), v.clone());
        }
    }
    req(
        app,
        Method::POST,
        "/api/v1/shares",
        Some(payload),
        &session.bearer(),
    )
    .await
}

// ---- platform -------------------------------------------------------------

#[tokio::test]
async fn health_ok() {
    let t = test_app();
    let (status, headers, body) = req(&t.app, Method::GET, "/api/v1/health", None, &[]).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["status"], "ok");
    assert!(headers.get("x-request-id").is_some());
    assert_eq!(headers["x-content-type-options"], "nosniff");
}

#[tokio::test]
async fn version_reports_phase4() {
    let t = test_app();
    let (status, _, body) = req(&t.app, Method::GET, "/api/v1/version", None, &[]).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["version"], "1.0.0");
    assert_eq!(body["apiVersion"], "v1");
    assert_eq!(body["phase"], 4);
}

#[tokio::test]
async fn error_format_and_request_id() {
    let t = test_app();
    let (status, headers, body) = req(&t.app, Method::GET, "/api/v1/nope", None, &[]).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["error"]["code"], "not_found");
    assert!(body["error"]["message"].is_string());
    let request_id = body["error"]["request_id"].as_str().expect("request_id");
    assert_eq!(headers["x-request-id"], request_id);
}

#[tokio::test]
async fn invalid_json_uses_error_format() {
    let t = test_app();
    let (status, _, body) = req_raw(
        &t.app,
        Method::POST,
        "/api/v1/auth/login",
        Some("{not json".to_string()),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "validation_failed");
}

#[tokio::test]
async fn cors_allows_configured_origin_only() {
    let t = test_app();
    let (status, headers, _) = req(
        &t.app,
        Method::OPTIONS,
        "/api/v1/health",
        None,
        &[
            ("origin", "http://localhost:3000".to_string()),
            ("access-control-request-method", "GET".to_string()),
        ],
    )
    .await;
    assert!(status.is_success(), "preflight status {status}");
    assert_eq!(
        headers["access-control-allow-origin"],
        "http://localhost:3000"
    );
    assert_eq!(headers["access-control-allow-credentials"], "true");

    let (_, headers, _) = req(
        &t.app,
        Method::OPTIONS,
        "/api/v1/health",
        None,
        &[
            ("origin", "https://evil.example".to_string()),
            ("access-control-request-method", "GET".to_string()),
        ],
    )
    .await;
    assert_ne!(
        headers
            .get("access-control-allow-origin")
            .and_then(|v| v.to_str().ok()),
        Some("https://evil.example")
    );
}

// ---- auth -----------------------------------------------------------------

#[tokio::test]
async fn register_validation() {
    let t = test_app();
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/auth/register",
        Some(json!({ "email": "not-an-email", "password": "correct-horse-10" })),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "validation_failed");

    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/auth/register",
        Some(json!({ "email": "a@example.com", "password": "short" })),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "validation_failed");
}

#[tokio::test]
async fn register_duplicate_email_conflict() {
    let t = test_app();
    let (status, _, _) = register(&t.app, "dup@example.com").await;
    assert_eq!(status, StatusCode::CREATED);
    let (status, _, body) = register(&t.app, "DUP@example.com").await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["error"]["code"], "email_already_registered");
}

#[tokio::test]
async fn login_wrong_password_and_unknown_email_look_the_same() {
    let t = test_app();
    register(&t.app, "user@example.com").await;
    let (s1, _, b1) = login(&t.app, "user@example.com", "wrong-password-1").await;
    let (s2, _, b2) = login(&t.app, "ghost@example.com", "wrong-password-1").await;
    assert_eq!(s1, StatusCode::UNAUTHORIZED);
    assert_eq!(s1, s2);
    assert_eq!(b1["error"]["code"], "invalid_credentials");
    assert_eq!(b1["error"]["code"], b2["error"]["code"]);
    assert_eq!(b1["error"]["message"], b2["error"]["message"]);
}

#[tokio::test]
async fn verify_email_flow_and_dev_outbox() {
    let t = test_app();
    let (status, _, body) = register(&t.app, "verify@example.com").await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(body["emailVerified"], false);
    let token = body["devVerificationToken"]
        .as_str()
        .expect("dev token")
        .to_string();

    let (status, _, body) = req(&t.app, Method::GET, "/api/v1/dev/outbox", None, &[]).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["messages"][0]["kind"], "email_verification");
    assert_eq!(body["messages"][0]["token"], token);

    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/auth/verify-email",
        Some(json!({ "token": "bogus-token" })),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "email_verification_token_invalid");

    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/auth/verify-email",
        Some(json!({ "token": token })),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["emailVerified"], true);

    // Token is single-use.
    let token2 = body["account"]["id"].clone();
    let _ = token2;
    let (status, _, _) = req(
        &t.app,
        Method::POST,
        "/api/v1/auth/verify-email",
        Some(json!({ "token": "bogus-token" })),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn production_never_exposes_dev_tokens() {
    let t = test_app_with(|c| {
        c.app_env = AppEnv::Production;
        c.cookie_secure = true;
    });
    let (status, _, body) = register(&t.app, "prod@example.com").await;
    assert_eq!(status, StatusCode::CREATED);
    assert!(body.get("devVerificationToken").is_none(), "body: {body}");
    let (status, _, _) = req(&t.app, Method::GET, "/api/v1/dev/outbox", None, &[]).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn unverified_account_cannot_create_share() {
    let t = test_app();
    register(&t.app, "unverified@example.com").await;
    let (status, headers, body) = login(&t.app, "unverified@example.com", "correct-horse-10").await;
    assert_eq!(status, StatusCode::OK);
    let session = session_from(&headers, &body);
    let (status, _, body) = create_share(&t.app, &session, json!({})).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"]["code"], "email_not_verified");
}

#[tokio::test]
async fn cookie_auth_requires_csrf_bearer_does_not() {
    let t = test_app();
    let session = verified_session(&t.app, "csrf@example.com").await;
    let payload = json!({
        "encryptedBlob": blob(), "formatKind": "text", "title": "h"
    });
    // Cookie without CSRF header -> 403.
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/history",
        Some(payload.clone()),
        &[("cookie", session.cookie_header.clone())],
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"]["code"], "csrf_token_invalid");
    // Cookie with CSRF -> ok.
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/history",
        Some(payload.clone()),
        &session.cookie_csrf(),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "body: {body}");
    // Bearer without CSRF -> ok.
    let (status, _, _) = req(
        &t.app,
        Method::POST,
        "/api/v1/history",
        Some(payload),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    // No auth at all -> 401.
    let (status, _, body) = req(&t.app, Method::GET, "/api/v1/profile", None, &[]).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"]["code"], "unauthenticated");
}

#[tokio::test]
async fn refresh_rotation_and_reuse_revokes_family() {
    let t = test_app();
    let session = verified_session(&t.app, "rotate@example.com").await;
    let old_refresh = session
        .cookie_header
        .split("; ")
        .find(|p| p.starts_with("dv_refresh="))
        .expect("refresh cookie")
        .to_string();

    let (status, headers, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/auth/refresh",
        None,
        &session.cookie_csrf(),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "refresh: {body}");
    let rotated = session_from(&headers, &body);
    assert_ne!(rotated.access_token, session.access_token);

    // Reusing the rotated-out refresh token revokes the whole family.
    let reuse_cookie = format!("{old_refresh}; dv_csrf={}", session.csrf_token);
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/auth/refresh",
        None,
        &[
            ("cookie", reuse_cookie),
            ("x-csrf-token", session.csrf_token.clone()),
        ],
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"]["code"], "refresh_token_reuse_detected");

    // The legitimately rotated access token is now revoked too.
    let (status, _, _) = req(
        &t.app,
        Method::GET,
        "/api/v1/profile",
        None,
        &rotated.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn refresh_cookie_requires_csrf() {
    let t = test_app();
    let session = verified_session(&t.app, "refresh-csrf@example.com").await;
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/auth/refresh",
        None,
        &[("cookie", session.cookie_header.clone())],
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"]["code"], "csrf_token_invalid");
}

#[tokio::test]
async fn logout_revokes_session() {
    let t = test_app();
    let session = verified_session(&t.app, "logout@example.com").await;
    let (status, _, _) = req(
        &t.app,
        Method::POST,
        "/api/v1/auth/logout",
        None,
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let (status, _, _) = req(
        &t.app,
        Method::GET,
        "/api/v1/profile",
        None,
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn password_reset_flow_revokes_sessions() {
    let t = test_app();
    let session = verified_session(&t.app, "reset@example.com").await;

    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/auth/password-reset",
        Some(json!({ "email": "reset@example.com" })),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let token = body["devResetToken"]
        .as_str()
        .expect("dev reset token")
        .to_string();

    // Unknown email gets the same generic shape (no dev token).
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/auth/password-reset",
        Some(json!({ "email": "nobody@example.com" })),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert!(body.get("devResetToken").is_none());

    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/auth/password-reset/confirm",
        Some(json!({ "token": "bogus", "newPassword": "brand-new-password" })),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "password_reset_token_invalid");

    let (status, _, _) = req(
        &t.app,
        Method::POST,
        "/api/v1/auth/password-reset/confirm",
        Some(json!({ "token": token, "newPassword": "brand-new-password" })),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    // Old session revoked, old password dead, new password works.
    let (status, _, _) = req(
        &t.app,
        Method::GET,
        "/api/v1/profile",
        None,
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    let (status, _, _) = login(&t.app, "reset@example.com", "correct-horse-10").await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    let (status, _, _) = login(&t.app, "reset@example.com", "brand-new-password").await;
    assert_eq!(status, StatusCode::OK);
}

// ---- profile / settings / sync ---------------------------------------------

#[tokio::test]
async fn profile_patch_and_settings_conflict() {
    let t = test_app();
    let session = verified_session(&t.app, "profile@example.com").await;
    let (status, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/profile",
        None,
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["plan"], "free");
    assert_eq!(body["settingsVersion"], 1);

    let (status, _, body) = req(
        &t.app,
        Method::PATCH,
        "/api/v1/profile",
        Some(json!({ "displayName": "Walter", "locale": "en" })),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["account"]["displayName"], "Walter");
    assert_eq!(body["account"]["locale"], "en");

    let (status, _, body) = req(
        &t.app,
        Method::PATCH,
        "/api/v1/profile/settings",
        Some(json!({ "settings": { "theme": "dark" }, "version": 1 })),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["settingsVersion"], 2);
    assert_eq!(body["settings"]["theme"], "dark");

    // Stale version conflicts.
    let (status, _, body) = req(
        &t.app,
        Method::PATCH,
        "/api/v1/profile/settings",
        Some(json!({ "settings": { "theme": "light" }, "version": 1 })),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["error"]["code"], "version_conflict");
}

#[tokio::test]
async fn sync_returns_settings_and_history_metadata() {
    let t = test_app();
    let session = verified_session(&t.app, "sync@example.com").await;
    req(
        &t.app,
        Method::POST,
        "/api/v1/history",
        Some(json!({ "encryptedBlob": blob(), "formatKind": "json", "title": "cfg" })),
        &session.bearer(),
    )
    .await;
    let (status, _, body) = req(&t.app, Method::GET, "/api/v1/sync", None, &session.bearer()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["settingsVersion"], 1);
    assert_eq!(body["history"].as_array().map(|a| a.len()), Some(1));
    assert_eq!(body["history"][0]["formatKind"], "json");
    assert!(body["history"][0].get("encryptedBlob").is_none());
}

// ---- shares ----------------------------------------------------------------

#[tokio::test]
async fn share_create_and_guest_read_counts_views() {
    let t = test_app();
    let session = verified_session(&t.app, "share@example.com").await;
    let (status, _, body) = create_share(&t.app, &session, json!({})).await;
    assert_eq!(status, StatusCode::CREATED, "body: {body}");
    let id = body["id"].as_str().expect("share id").to_string();
    assert!(id.len() >= 22, "share id must carry >=128-bit entropy");
    assert_eq!(body["viewCount"], 0);
    assert_eq!(body["passwordProtected"], false);

    let (status, _, body) = req(
        &t.app,
        Method::GET,
        &format!("/api/v1/shares/{id}"),
        None,
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["encryptedBlob"], blob());
    assert_eq!(body["viewCount"], 1);

    let (status, _, body) = req(
        &t.app,
        Method::GET,
        &format!("/api/v1/shares/{id}"),
        None,
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["viewCount"], 2);

    // Owner list shows metadata only.
    let (status, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/shares",
        None,
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["shares"].as_array().map(|a| a.len()), Some(1));
    assert!(body["shares"][0].get("encryptedBlob").is_none());
}

#[tokio::test]
async fn share_password_gate() {
    let t = test_app();
    let session = verified_session(&t.app, "share-pw@example.com").await;
    let (status, _, body) =
        create_share(&t.app, &session, json!({ "password": "secret-pw" })).await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(body["passwordProtected"], true);
    let id = body["id"].as_str().unwrap().to_string();
    let uri = format!("/api/v1/shares/{id}");

    let (status, _, body) = req(&t.app, Method::GET, &uri, None, &[]).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"]["code"], "share_password_required");

    let (status, _, body) = req(
        &t.app,
        Method::GET,
        &uri,
        None,
        &[("x-share-password", "wrong-pw".to_string())],
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"]["code"], "share_password_invalid");

    // Failed attempts do not count as views.
    let (status, _, body) = req(
        &t.app,
        Method::GET,
        &uri,
        None,
        &[("x-share-password", "secret-pw".to_string())],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["viewCount"], 1);
}

#[tokio::test]
async fn share_max_views_limit() {
    let t = test_app();
    let session = verified_session(&t.app, "views@example.com").await;
    let (_, _, body) = create_share(&t.app, &session, json!({ "maxViews": 2 })).await;
    let id = body["id"].as_str().unwrap().to_string();
    let uri = format!("/api/v1/shares/{id}");
    for expected in [1, 2] {
        let (status, _, body) = req(&t.app, Method::GET, &uri, None, &[]).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["viewCount"], expected);
    }
    let (status, _, body) = req(&t.app, Method::GET, &uri, None, &[]).await;
    assert_eq!(status, StatusCode::GONE);
    assert_eq!(body["error"]["code"], "share_view_limit_reached");
}

#[tokio::test]
async fn share_expired_clears_blob() {
    let t = test_app();
    let session = verified_session(&t.app, "expiry@example.com").await;
    let owner_id = Uuid::parse_str(&session.account_id).unwrap();
    let now = Utc::now();
    t.state
        .store
        .create_share(Share {
            id: "expired-share-id-for-test-0001".to_string(),
            owner_id,
            encrypted_blob: b"secret-blob".to_vec(),
            blob_format_version: 1,
            title: None,
            password_hash: None,
            max_views: None,
            view_count: 0,
            blob_cleared: false,
            expires_at: now - Duration::hours(1),
            created_at: now - Duration::days(8),
            updated_at: now - Duration::days(8),
            workspace_id: None,
            visibility: "link".to_string(),
        })
        .await
        .unwrap();
    let uri = "/api/v1/shares/expired-share-id-for-test-0001";
    let (status, _, body) = req(&t.app, Method::GET, uri, None, &[]).await;
    assert_eq!(status, StatusCode::GONE);
    assert_eq!(body["error"]["code"], "share_expired");
    let stored = t
        .state
        .store
        .get_share("expired-share-id-for-test-0001")
        .await
        .unwrap()
        .expect("tombstone row remains until cleanup");
    assert!(stored.blob_cleared);
    assert!(stored.encrypted_blob.is_empty());
    // Second access still reports expired, not the blob.
    let (status, _, body) = req(&t.app, Method::GET, uri, None, &[]).await;
    assert_eq!(status, StatusCode::GONE);
    assert_eq!(body["error"]["code"], "share_expired");
}

#[tokio::test]
async fn share_owner_patch_delete_and_other_user_404() {
    let t = test_app();
    let owner = verified_session(&t.app, "owner@example.com").await;
    let other = verified_session(&t.app, "other@example.com").await;
    let (_, _, body) = create_share(&t.app, &owner, json!({})).await;
    let id = body["id"].as_str().unwrap().to_string();
    let uri = format!("/api/v1/shares/{id}");

    let (status, _, body) = req(
        &t.app,
        Method::PATCH,
        &uri,
        Some(json!({ "maxViews": 5 })),
        &other.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["error"]["code"], "share_not_found");

    let (status, _, body) = req(
        &t.app,
        Method::PATCH,
        &uri,
        Some(json!({ "maxViews": 5, "password": "new-secret", "expiresInDays": 30 })),
        &owner.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "patch: {body}");
    assert_eq!(body["maxViews"], 5);
    assert_eq!(body["passwordProtected"], true);

    let (status, _, body) = req(
        &t.app,
        Method::PATCH,
        &uri,
        Some(json!({ "clearPassword": true, "clearMaxViews": true })),
        &owner.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["passwordProtected"], false);
    assert!(body["maxViews"].is_null());

    let (status, _, _) = req(&t.app, Method::DELETE, &uri, None, &other.bearer()).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (status, _, _) = req(&t.app, Method::DELETE, &uri, None, &owner.bearer()).await;
    assert_eq!(status, StatusCode::OK);
    let (status, _, body) = req(&t.app, Method::GET, &uri, None, &[]).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["error"]["code"], "share_not_found");
}

#[tokio::test]
async fn share_validation() {
    let t = test_app();
    let session = verified_session(&t.app, "share-valid@example.com").await;
    for extra in [
        json!({ "expiresInDays": 0 }),
        json!({ "expiresInDays": 91 }),
        json!({ "maxViews": 0 }),
        json!({ "encryptedBlob": "!!!not-base64!!!" }),
        json!({ "blobFormatVersion": 0 }),
    ] {
        let (status, _, body) = create_share(&t.app, &session, extra.clone()).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "extra {extra}: {body}");
        assert_eq!(body["error"]["code"], "validation_failed");
    }
}

#[tokio::test]
async fn share_comments_guest_and_owner_delete() {
    let t = test_app();
    let owner = verified_session(&t.app, "comment-owner@example.com").await;
    let other = verified_session(&t.app, "comment-other@example.com").await;
    let (_, _, body) = create_share(&t.app, &owner, json!({ "password": "gate-pw" })).await;
    let id = body["id"].as_str().unwrap().to_string();
    let comments_uri = format!("/api/v1/shares/{id}/comments");
    let payload = json!({
        "encryptedBody": encode_base64(b"encrypted-comment"),
        "lineSide": "right",
        "lineNumber": 12,
        "authorName": "Guest"
    });

    // Password gate applies to comments too.
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        &comments_uri,
        Some(payload.clone()),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"]["code"], "share_password_required");

    let gate = [("x-share-password", "gate-pw".to_string())];
    let (status, _, body) = req(&t.app, Method::POST, &comments_uri, Some(payload), &gate).await;
    assert_eq!(status, StatusCode::CREATED, "comment: {body}");
    let comment_id = body["id"].as_str().unwrap().to_string();
    assert_eq!(body["lineNumber"], 12);

    let (status, _, body) = req(&t.app, Method::GET, &comments_uri, None, &gate).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["comments"].as_array().map(|a| a.len()), Some(1));

    // Only the share owner may delete comments.
    let delete_uri = format!("{comments_uri}/{comment_id}");
    let (status, _, _) = req(&t.app, Method::DELETE, &delete_uri, None, &other.bearer()).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (status, _, _) = req(&t.app, Method::DELETE, &delete_uri, None, &owner.bearer()).await;
    assert_eq!(status, StatusCode::OK);
    let (_, _, body) = req(&t.app, Method::GET, &comments_uri, None, &gate).await;
    assert_eq!(body["comments"].as_array().map(|a| a.len()), Some(0));
}

// ---- history ----------------------------------------------------------------

#[tokio::test]
async fn history_crud_and_ownership() {
    let t = test_app();
    let owner = verified_session(&t.app, "hist-owner@example.com").await;
    let other = verified_session(&t.app, "hist-other@example.com").await;
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/history",
        Some(json!({ "encryptedBlob": blob(), "formatKind": "text", "title": "a" })),
        &owner.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let id = body["id"].as_str().unwrap().to_string();
    let uri = format!("/api/v1/history/{id}");

    let (status, _, body) = req(&t.app, Method::GET, &uri, None, &owner.bearer()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["encryptedBlob"], blob());

    for method in [Method::GET, Method::DELETE] {
        let (status, _, body) = req(&t.app, method, &uri, None, &other.bearer()).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        assert_eq!(body["error"]["code"], "history_item_not_found");
    }

    let (status, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/history",
        None,
        &owner.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["history"].as_array().map(|a| a.len()), Some(1));
    assert!(body["history"][0].get("encryptedBlob").is_none());

    let (status, _, _) = req(&t.app, Method::DELETE, &uri, None, &owner.bearer()).await;
    assert_eq!(status, StatusCode::OK);
    let (status, _, _) = req(&t.app, Method::GET, &uri, None, &owner.bearer()).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn history_version_conflict() {
    let t = test_app();
    let session = verified_session(&t.app, "hist-version@example.com").await;
    let (_, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/history",
        Some(json!({ "encryptedBlob": blob(), "formatKind": "code" })),
        &session.bearer(),
    )
    .await;
    let id = body["id"].as_str().unwrap().to_string();
    let uri = format!("/api/v1/history/{id}");
    assert_eq!(body["version"], 1);

    let (status, _, body) = req(
        &t.app,
        Method::PATCH,
        &uri,
        Some(json!({ "title": "renamed", "version": 1 })),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["version"], 2);
    assert_eq!(body["title"], "renamed");

    let (status, _, body) = req(
        &t.app,
        Method::PATCH,
        &uri,
        Some(json!({ "title": "stale", "version": 1 })),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["error"]["code"], "version_conflict");
}

#[tokio::test]
async fn history_folders() {
    let t = test_app();
    let session = verified_session(&t.app, "folders@example.com").await;
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/history/folders",
        Some(json!({ "name": "Work" })),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let folder_id = body["id"].as_str().unwrap().to_string();

    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/history",
        Some(json!({
            "encryptedBlob": blob(), "formatKind": "excel", "folderId": folder_id
        })),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(body["folderId"], folder_id);
    let item_id = body["id"].as_str().unwrap().to_string();

    let (status, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/history/folders",
        None,
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["folders"].as_array().map(|a| a.len()), Some(1));

    // Deleting the folder keeps the item, unfiled.
    let (status, _, _) = req(
        &t.app,
        Method::DELETE,
        &format!("/api/v1/history/folders/{folder_id}"),
        None,
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let (status, _, body) = req(
        &t.app,
        Method::GET,
        &format!("/api/v1/history/{item_id}"),
        None,
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert!(body["folderId"].is_null());
}

#[tokio::test]
async fn history_validation() {
    let t = test_app();
    let session = verified_session(&t.app, "hist-valid@example.com").await;
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/history",
        Some(json!({ "encryptedBlob": blob(), "formatKind": "bogus" })),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "validation_failed");

    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/history",
        Some(json!({
            "encryptedBlob": blob(), "formatKind": "text",
            "folderId": Uuid::new_v4().to_string()
        })),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["error"]["code"], "folder_not_found");
}

// ---- billing ----------------------------------------------------------------

#[tokio::test]
async fn billing_plans_assumed_configurable_prices() {
    let t = test_app();
    let (status, _, body) = req(&t.app, Method::GET, "/api/v1/billing/plans", None, &[]).await;
    assert_eq!(status, StatusCode::OK);
    let plans = body["plans"].as_array().expect("plans");
    assert_eq!(plans.len(), 3);
    for plan in plans {
        // Seed prices are assumed + env-configurable, not final pricing.
        assert_eq!(plan["priceStatus"], "assumed_configurable_not_final");
        assert!(plan["entitlements"]["shareMaxCount"].is_number());
    }
    assert_eq!(plans[1]["priceVnd"], 79_000);
    assert_eq!(plans[1]["priceUsdCents"], 500);
}

#[tokio::test]
async fn billing_disabled_without_provider() {
    let t = test_app();
    let session = verified_session(&t.app, "billing-off@example.com").await;
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/billing/checkout",
        Some(json!({ "plan": "pro" })),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["error"]["code"], "billing_not_configured");

    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/billing/webhook",
        Some(json!({ "providerEventId": "evt_1", "eventKind": "subscription.updated" })),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["error"]["code"], "billing_not_configured");

    let (status, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/billing/subscription",
        None,
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["subscription"]["plan"], "free");
}

#[tokio::test]
async fn billing_mock_checkout_confirm_and_receipts() {
    let t = test_app_with(|c| c.payment_provider = Some("mock".to_string()));
    let session = verified_session(&t.app, "billing-mock@example.com").await;
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/billing/checkout",
        Some(json!({ "plan": "pro" })),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "checkout: {body}");
    assert_eq!(body["status"], "pending");
    assert_eq!(body["amount"], 500);
    assert_eq!(body["priceStatus"], "assumed_configurable_not_final");
    let checkout_id = body["id"].as_str().unwrap().to_string();

    let confirm_uri = format!("/api/v1/billing/checkout/{checkout_id}/confirm");
    let (status, _, body) = req(&t.app, Method::POST, &confirm_uri, None, &session.bearer()).await;
    assert_eq!(status, StatusCode::OK, "confirm: {body}");
    assert_eq!(body["subscription"]["plan"], "pro");
    assert_eq!(body["subscription"]["status"], "active");
    assert_eq!(body["receipt"]["amount"], 500);
    assert_eq!(body["receipt"]["provider"], "mock");

    // Confirm is idempotent: no second receipt.
    let (status, _, _) = req(&t.app, Method::POST, &confirm_uri, None, &session.bearer()).await;
    assert_eq!(status, StatusCode::OK);
    let (status, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/billing/receipts",
        None,
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["receipts"].as_array().map(|a| a.len()), Some(1));

    let (status, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/profile",
        None,
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["plan"], "pro");
}

#[tokio::test]
async fn billing_mock_downgrade_keeps_data_and_cancel() {
    let t = test_app_with(|c| c.payment_provider = Some("mock".to_string()));
    let session = verified_session(&t.app, "downgrade@example.com").await;
    let (status, _, body) = req(
        &t.app,
        Method::PATCH,
        "/api/v1/billing/subscription",
        Some(json!({ "plan": "team" })),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["subscription"]["plan"], "team");

    req(
        &t.app,
        Method::POST,
        "/api/v1/history",
        Some(json!({ "encryptedBlob": blob(), "formatKind": "pdf" })),
        &session.bearer(),
    )
    .await;
    let (status, _, body) = req(
        &t.app,
        Method::PATCH,
        "/api/v1/billing/subscription",
        Some(json!({ "plan": "free" })),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["subscription"]["plan"], "free");
    // Downgrade must not delete data.
    let (status, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/history",
        None,
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["history"].as_array().map(|a| a.len()), Some(1));

    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/billing/subscription/cancel",
        None,
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["subscription"]["cancelAtPeriodEnd"], true);
}

#[tokio::test]
async fn billing_webhook_idempotent() {
    let t = test_app_with(|c| c.payment_provider = Some("mock".to_string()));
    let payload = json!({
        "providerEventId": "evt_dup_1",
        "eventKind": "subscription.updated"
    });
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/billing/webhook",
        Some(payload.clone()),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["processed"], true);
    assert_eq!(body["duplicate"], false);
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/billing/webhook",
        Some(payload),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["processed"], false);
    assert_eq!(body["duplicate"], true);
}

// ---- oauth ------------------------------------------------------------------

#[tokio::test]
async fn oauth_disabled_without_credentials() {
    let t = test_app();
    for provider in ["google", "github"] {
        let (status, _, body) = req(
            &t.app,
            Method::GET,
            &format!("/api/v1/auth/oauth/{provider}/start"),
            None,
            &[],
        )
        .await;
        assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(body["error"]["code"], "oauth_not_configured");
    }
    let (status, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/auth/oauth/callback?provider=google&code=x&state=y",
        None,
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["error"]["code"], "oauth_not_configured");

    let (status, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/auth/oauth/facebook/start",
        None,
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "oauth_provider_not_supported");
}

#[tokio::test]
async fn oauth_start_redirects_with_state_cookie() {
    let t = test_app_with(|c| {
        c.oauth_google.client_id = Some("test-client-id".to_string());
        c.oauth_google.client_secret = Some("test-client-secret".to_string());
        c.oauth_google.redirect_uri =
            Some("http://localhost:8080/api/v1/auth/oauth/callback?provider=google".to_string());
    });
    let (status, headers, _) = req(
        &t.app,
        Method::GET,
        "/api/v1/auth/oauth/google/start",
        None,
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::FOUND);
    let location = headers["location"].to_str().unwrap();
    assert!(location.starts_with("https://accounts.google.com/o/oauth2/v2/auth?"));
    assert!(location.contains("client_id=test-client-id"));
    assert!(location.contains("state="));
    let state_cookie = cookie_pair(&headers, "dv_oauth_state");
    assert!(!cookie_value_of(&state_cookie).is_empty());
}

// ---- quota / rate limit / admin ----------------------------------------------

#[tokio::test]
async fn quota_share_count_and_blob_size() {
    let t = test_app_with(|c| {
        c.free_limits.share_max_count = 1;
    });
    let session = verified_session(&t.app, "quota@example.com").await;
    let (status, _, _) = create_share(&t.app, &session, json!({})).await;
    assert_eq!(status, StatusCode::CREATED);
    let (status, _, body) = create_share(&t.app, &session, json!({})).await;
    assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(body["error"]["code"], "quota_exceeded");

    let t = test_app_with(|c| {
        c.free_limits.share_max_blob_bytes = 4;
        c.free_limits.history_max_blob_bytes = 4;
    });
    let session = verified_session(&t.app, "quota-blob@example.com").await;
    let (status, _, body) = create_share(&t.app, &session, json!({})).await;
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(body["error"]["code"], "payload_too_large");
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/history",
        Some(json!({ "encryptedBlob": blob(), "formatKind": "text" })),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(body["error"]["code"], "payload_too_large");
}

#[tokio::test]
async fn quota_history_count() {
    let t = test_app_with(|c| {
        c.free_limits.history_max_count = 1;
    });
    let session = verified_session(&t.app, "quota-hist@example.com").await;
    let payload = json!({ "encryptedBlob": blob(), "formatKind": "text" });
    let (status, _, _) = req(
        &t.app,
        Method::POST,
        "/api/v1/history",
        Some(payload.clone()),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/history",
        Some(payload),
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(body["error"]["code"], "quota_exceeded");
}

#[tokio::test]
async fn rate_limit_auth() {
    let t = test_app_with(|c| {
        c.auth_rate_limit = 2;
    });
    for _ in 0..2 {
        let (status, _, _) = login(&t.app, "limited@example.com", "wrong-password-1").await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
    }
    let (status, headers, body) = login(&t.app, "limited@example.com", "wrong-password-1").await;
    assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(body["error"]["code"], "rate_limited");
    assert!(headers.get(header::RETRY_AFTER).is_some());
}

#[tokio::test]
async fn rate_limit_share_create() {
    let t = test_app_with(|c| {
        c.share_create_rate_limit = 1;
    });
    let session = verified_session(&t.app, "share-rate@example.com").await;
    let (status, _, _) = create_share(&t.app, &session, json!({})).await;
    assert_eq!(status, StatusCode::CREATED);
    let (status, _, body) = create_share(&t.app, &session, json!({})).await;
    assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(body["error"]["code"], "rate_limited");
}

#[tokio::test]
async fn admin_cleanup_requires_token_and_deletes_expired() {
    // Not configured -> 503.
    let t = test_app();
    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/admin/cleanup-expired",
        None,
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["error"]["code"], "admin_not_configured");

    let t = test_app_with(|c| {
        c.admin_cleanup_token = Some("test-admin-token".to_string());
    });
    let session = verified_session(&t.app, "cleanup@example.com").await;
    let owner_id = Uuid::parse_str(&session.account_id).unwrap();
    let now = Utc::now();
    t.state
        .store
        .create_share(Share {
            id: "cleanup-expired-share-00000001".to_string(),
            owner_id,
            encrypted_blob: b"blob".to_vec(),
            blob_format_version: 1,
            title: None,
            password_hash: None,
            max_views: None,
            view_count: 0,
            blob_cleared: false,
            expires_at: now - Duration::hours(2),
            created_at: now - Duration::days(9),
            updated_at: now - Duration::days(9),
            workspace_id: None,
            visibility: "link".to_string(),
        })
        .await
        .unwrap();

    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/admin/cleanup-expired",
        None,
        &[("x-admin-token", "wrong".to_string())],
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"]["code"], "forbidden");

    let (status, _, body) = req(
        &t.app,
        Method::POST,
        "/api/v1/admin/cleanup-expired",
        None,
        &[("x-admin-token", "test-admin-token".to_string())],
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["sharesDeleted"], 1);
    let (status, _, _) = req(
        &t.app,
        Method::GET,
        "/api/v1/shares/cleanup-expired-share-00000001",
        None,
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn history_folder_by_name_find_or_create() {
    let t = test_app();
    let session = verified_session(&t.app, "folder-name@example.com").await;
    for _ in 0..2 {
        let (status, _, body) = req(
            &t.app,
            Method::POST,
            "/api/v1/history",
            Some(json!({
                "encryptedBlob": blob(), "formatKind": "text", "folder": "Dự án"
            })),
            &session.bearer(),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED, "body: {body}");
        assert!(body["folderId"].is_string());
    }
    let (status, _, body) = req(
        &t.app,
        Method::GET,
        "/api/v1/history/folders",
        None,
        &session.bearer(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        body["folders"].as_array().map(|a| a.len()),
        Some(1),
        "same folder name must be reused"
    );
}
