//! Billing (#49/#50): Stripe Checkout, Paddle Billing, VietQR transfer and
//! the dev mock. Prices are env configuration seeded with ASSUMED values
//! from the pricing doc — not final pricing; Walter edits them via env.
//! A provider is enabled only when its credentials are configured.
//! Webhooks verify provider signatures over the raw body, reject stale
//! timestamps (replay window) and are idempotent by provider event id.
//! Secrets and payloads are never logged. Downgrading never deletes data.

use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, Method, StatusCode};
use axum::response::Response;
use axum::routing::{get, post};
use axum::Router;
use chrono::{DateTime, Duration, TimeZone, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::config::PlanLimits;
use crate::error::{ApiError, ApiResult};
use crate::models::{BillingEvent, BillingReceipt, CheckoutSession, Subscription};
use crate::security::{constant_time_eq, hmac_sha256_hex};
use crate::{
    authenticate, ensure_account_defaults, free_subscription_json, json_response,
    subscription_json, AppJson, AppState,
};

const PRICE_STATUS: &str = "assumed_configurable_not_final";
const WEBHOOK_TOLERANCE_SECS: i64 = 300;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/billing/plans", get(plans))
        .route(
            "/api/v1/billing/subscription",
            get(get_subscription).patch(patch_subscription),
        )
        .route(
            "/api/v1/billing/subscription/cancel",
            post(cancel_subscription),
        )
        .route("/api/v1/billing/checkout", post(create_checkout))
        .route("/api/v1/billing/checkout/{id}", get(get_checkout))
        .route(
            "/api/v1/billing/checkout/{id}/confirm",
            post(confirm_checkout),
        )
        .route("/api/v1/billing/receipts", get(list_receipts))
        .route("/api/v1/billing/webhook", post(webhook_mock))
        .route("/api/v1/billing/webhook/{provider}", post(webhook_provider))
        .route("/api/v1/billing/vietqr/confirm", post(vietqr_admin_confirm))
}

fn legacy_mock(state: &AppState) -> bool {
    state.config.payment_provider.as_deref() == Some("mock")
}

fn enabled_providers(state: &AppState) -> Vec<&'static str> {
    state.config.billing.enabled_providers(legacy_mock(state))
}

fn provider_enabled(state: &AppState, provider: &str) -> bool {
    state
        .config
        .billing
        .provider_enabled(provider, legacy_mock(state))
}

fn billing_not_configured() -> ApiError {
    ApiError::new(
        StatusCode::SERVICE_UNAVAILABLE,
        "billing_not_configured",
        "Billing provider is not configured (missing credentials).",
    )
}

fn provider_error() -> ApiError {
    ApiError::new(
        StatusCode::BAD_GATEWAY,
        "billing_provider_error",
        "The payment provider could not complete the request.",
    )
}

fn entitlements(limits: &PlanLimits) -> Value {
    json!({
        "shareMaxCount": limits.share_max_count,
        "shareMaxBlobBytes": limits.share_max_blob_bytes,
        "historyMaxCount": limits.history_max_count,
        "historyMaxBlobBytes": limits.history_max_blob_bytes,
    })
}

async fn plans(State(state): State<AppState>) -> Response {
    let billing = &state.config.billing;
    let plan = |name: &str, limits: &PlanLimits| {
        let (vnd, usd_cents) = match name {
            "pro" => (billing.price_pro_vnd, billing.price_pro_usd_cents),
            "team" => (billing.price_team_vnd, billing.price_team_usd_cents),
            _ => (0, 0),
        };
        json!({
            "plan": name,
            "price": if name == "free" { json!(0) } else { json!(usd_cents) },
            "currency": "USD",
            "priceVnd": vnd,
            "priceUsdCents": usd_cents,
            "interval": "month",
            "priceStatus": PRICE_STATUS,
            "entitlements": entitlements(limits),
        })
    };
    json_response(
        StatusCode::OK,
        json!({
            "plans": [
                plan("free", &state.config.free_limits),
                plan("pro", &state.config.pro_limits),
                plan("team", &state.config.team_limits),
            ],
            "priceStatus": PRICE_STATUS,
            "providers": enabled_providers(&state),
            "paymentProvider": enabled_providers(&state).first(),
        }),
        &[],
    )
}

fn validate_paid_plan(plan: &str) -> ApiResult<String> {
    match plan {
        "pro" | "team" => Ok(plan.to_string()),
        "free" => Err(ApiError::validation(
            "Checkout is only for paid plans (pro or team).",
        )),
        _ => Err(ApiError::validation("plan must be free, pro or team.")),
    }
}

fn validate_any_plan(plan: &str) -> ApiResult<String> {
    match plan {
        "free" | "pro" | "team" => Ok(plan.to_string()),
        _ => Err(ApiError::validation("plan must be free, pro or team.")),
    }
}

async fn current_subscription(state: &AppState, account_id: Uuid) -> ApiResult<Subscription> {
    ensure_account_defaults(state, account_id).await?;
    state
        .store
        .get_subscription(account_id)
        .await?
        .ok_or_else(ApiError::internal)
}

/// Apply a plan change (upgrade/downgrade/renew/cancel-effective).
/// `period_end: None` keeps the existing period for paid plans unless the
/// plan actually changes, in which case a fresh 30-day period starts.
#[allow(clippy::too_many_arguments)]
async fn apply_plan(
    state: &AppState,
    account_id: Uuid,
    plan: &str,
    provider: Option<String>,
    provider_ref: Option<String>,
    period_end: Option<DateTime<Utc>>,
    status: &str,
    cancel_at_period_end: bool,
) -> ApiResult<Subscription> {
    let mut subscription = current_subscription(state, account_id).await?;
    let now = Utc::now();
    let plan_changed = subscription.plan != plan;
    subscription.plan = plan.to_string();
    subscription.status = status.to_string();
    if provider.is_some() {
        subscription.provider = provider;
    }
    if provider_ref.is_some() {
        subscription.provider_ref = provider_ref;
    }
    subscription.cancel_at_period_end = cancel_at_period_end;
    subscription.current_period_end = if plan == "free" {
        None
    } else if let Some(end) = period_end {
        Some(end)
    } else if plan_changed || subscription.current_period_end.is_none() {
        Some(now + Duration::days(30))
    } else {
        subscription.current_period_end
    };
    subscription.updated_at = now;
    state.store.upsert_subscription(subscription).await
}

async fn get_subscription(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let subscription = state.store.get_subscription(auth.account.id).await?;
    let payload = match &subscription {
        Some(sub) => subscription_json(sub),
        None => free_subscription_json(auth.account.id),
    };
    Ok(json_response(
        StatusCode::OK,
        json!({ "subscription": payload }),
        &[],
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlanRequest {
    plan: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CheckoutRequest {
    plan: String,
    provider: Option<String>,
}

fn checkout_json(state: &AppState, checkout: &CheckoutSession) -> Value {
    let mut value = json!({
        "id": checkout.id,
        "plan": checkout.plan,
        "provider": checkout.provider,
        "status": checkout.status,
        "amount": checkout.amount,
        "currency": checkout.currency,
        "priceStatus": PRICE_STATUS,
        "checkoutUrl": checkout.checkout_url,
        "paymentRef": checkout.payment_ref,
        "expiresAt": checkout.expires_at,
        "confirmPath": format!("/api/v1/billing/checkout/{}/confirm", checkout.id),
        "createdAt": checkout.created_at,
    });
    if checkout.provider == "vietqr" {
        if let (Some(payment_ref), Some(amount)) = (&checkout.payment_ref, checkout.amount) {
            let billing = &state.config.billing;
            value["vietqr"] = json!({
                "bankBin": billing.vietqr_bank_bin,
                "accountNo": billing.vietqr_account_no,
                "accountName": billing.vietqr_account_name,
                "amount": amount,
                "currency": "VND",
                "content": payment_ref,
                "qrPayload": vietqr_payload(
                    billing.vietqr_bank_bin.as_deref().unwrap_or_default(),
                    billing.vietqr_account_no.as_deref().unwrap_or_default(),
                    amount,
                    payment_ref,
                ),
            });
        }
    }
    value
}

fn receipt_json(receipt: &BillingReceipt) -> Value {
    json!({
        "id": receipt.id,
        "checkoutId": receipt.checkout_id,
        "plan": receipt.plan,
        "provider": receipt.provider,
        "providerRef": receipt.provider_ref,
        "amount": receipt.amount,
        "currency": receipt.currency,
        "status": receipt.status,
        "createdAt": receipt.created_at,
    })
}

async fn create_checkout(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    AppJson(body): AppJson<CheckoutRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let plan = validate_paid_plan(&body.plan)?;
    let providers = enabled_providers(&state);
    if providers.is_empty() {
        return Err(billing_not_configured());
    }
    let provider = match &body.provider {
        Some(requested) => {
            let requested = requested.trim().to_ascii_lowercase();
            if !providers.iter().any(|p| *p == requested) {
                return Err(billing_not_configured());
            }
            requested
        }
        // Prefer a real provider over the dev mock when both are on.
        None => providers
            .iter()
            .find(|p| **p != "mock")
            .copied()
            .unwrap_or(providers[0])
            .to_string(),
    };
    let (amount, currency) = state.config.billing.price_for(&plan, &provider);
    let now = Utc::now();
    let mut checkout = CheckoutSession {
        id: Uuid::new_v4(),
        account_id: auth.account.id,
        plan: plan.clone(),
        provider: provider.clone(),
        status: "pending".to_string(),
        created_at: now,
        updated_at: now,
        amount: Some(amount),
        currency: Some(currency.to_string()),
        provider_ref: None,
        checkout_url: None,
        payment_ref: None,
        expires_at: Some(now + Duration::hours(24)),
    };
    if provider == "vietqr" {
        // Unique reconciliation content the payer puts in the transfer
        // description; admin/webhook confirmation matches on it exactly.
        checkout.payment_ref = Some(format!(
            "DV{}",
            Uuid::new_v4().simple().to_string()[..16].to_ascii_uppercase()
        ));
    }
    let mut checkout = state.store.create_checkout(checkout).await?;
    // Ask the provider for a hosted checkout; on failure the local row is
    // canceled so it can never be confirmed later by accident.
    let hosted = match provider.as_str() {
        "stripe" => stripe_create_checkout(&state, &checkout).await,
        "paddle" => paddle_create_checkout(&state, &checkout).await,
        _ => Ok((None, None)),
    };
    match hosted {
        Ok((provider_ref, checkout_url)) => {
            checkout.provider_ref = provider_ref;
            checkout.checkout_url = checkout_url;
            checkout.updated_at = Utc::now();
            checkout = state.store.update_checkout(checkout).await?;
        }
        Err(err) => {
            checkout.status = "canceled".to_string();
            checkout.updated_at = Utc::now();
            let _ = state.store.update_checkout(checkout).await;
            return Err(err);
        }
    }
    Ok(json_response(
        StatusCode::CREATED,
        checkout_json(&state, &checkout),
        &[],
    ))
}

async fn get_checkout(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<Uuid>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let checkout = state
        .store
        .get_checkout(id, auth.account.id)
        .await?
        .ok_or_else(|| {
            ApiError::not_found("checkout_not_found", "Checkout session does not exist.")
        })?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "checkout": checkout_json(&state, &checkout) }),
        &[],
    ))
}

/// Complete a checkout exactly once: subscription + receipt. Replays
/// (webhook retries, double confirm) return the existing receipt.
async fn complete_checkout(
    state: &AppState,
    mut checkout: CheckoutSession,
    receipt_ref: Option<String>,
    subscription_ref: Option<String>,
    period_end: Option<DateTime<Utc>>,
) -> ApiResult<(Subscription, Option<BillingReceipt>)> {
    if checkout.status == "completed" {
        let subscription = current_subscription(state, checkout.account_id).await?;
        let receipt = state.store.get_receipt_by_checkout(checkout.id).await?;
        return Ok((subscription, receipt));
    }
    if checkout.status != "pending" {
        return Err(ApiError::conflict(
            "checkout_not_pending",
            "Checkout session is no longer pending.",
        ));
    }
    if let Some(expires_at) = checkout.expires_at {
        if expires_at < Utc::now() && checkout.provider == "vietqr" {
            checkout.status = "expired".to_string();
            checkout.updated_at = Utc::now();
            let _ = state.store.update_checkout(checkout).await;
            return Err(ApiError::conflict(
                "checkout_expired",
                "Checkout session has expired; create a new one.",
            ));
        }
    }
    checkout.status = "completed".to_string();
    checkout.updated_at = Utc::now();
    let checkout = state.store.update_checkout(checkout).await?;
    let subscription = apply_plan(
        state,
        checkout.account_id,
        &checkout.plan,
        Some(checkout.provider.clone()),
        subscription_ref.or_else(|| checkout.provider_ref.clone()),
        period_end,
        "active",
        false,
    )
    .await?;
    let receipt = issue_receipt(
        state,
        checkout.account_id,
        Some(checkout.id),
        &checkout.plan,
        &checkout.provider,
        checkout.amount,
        checkout.currency.clone(),
        receipt_ref,
    )
    .await?;
    Ok((subscription, receipt))
}

/// Issue a receipt unless one with the same provider ref already exists
/// (renewal webhook replay guard).
#[allow(clippy::too_many_arguments)]
async fn issue_receipt(
    state: &AppState,
    account_id: Uuid,
    checkout_id: Option<Uuid>,
    plan: &str,
    provider: &str,
    amount: Option<i64>,
    currency: Option<String>,
    provider_ref: Option<String>,
) -> ApiResult<Option<BillingReceipt>> {
    if let Some(reference) = &provider_ref {
        if let Some(existing) = state
            .store
            .get_receipt_by_provider_ref(provider, reference)
            .await?
        {
            return Ok(Some(existing));
        }
    }
    let receipt = state
        .store
        .create_receipt(BillingReceipt {
            id: Uuid::new_v4(),
            account_id,
            checkout_id,
            plan: plan.to_string(),
            provider: provider.to_string(),
            amount,
            currency,
            status: "paid".to_string(),
            created_at: Utc::now(),
            provider_ref,
        })
        .await?;
    Ok(Some(receipt))
}

async fn confirm_checkout(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<Uuid>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let checkout = state
        .store
        .get_checkout(id, auth.account.id)
        .await?
        .ok_or_else(|| {
            ApiError::not_found("checkout_not_found", "Checkout session does not exist.")
        })?;
    // Only the dev mock self-confirms. Real providers confirm via signed
    // webhook (Stripe/Paddle) or admin/generic webhook (VietQR) — a user
    // must never be able to mark their own real checkout paid.
    if checkout.provider != "mock" || !provider_enabled(&state, "mock") {
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "checkout_confirm_not_allowed",
            "This checkout is confirmed by the payment provider, not the client.",
        ));
    }
    let (subscription, receipt) =
        complete_checkout(&state, checkout.clone(), None, None, None).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({
            "checkout": { "id": checkout.id, "plan": checkout.plan, "status": "completed" },
            "subscription": subscription_json(&subscription),
            "receipt": receipt.as_ref().map(receipt_json),
        }),
        &[],
    ))
}

async fn patch_subscription(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    AppJson(body): AppJson<PlanRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let plan = validate_any_plan(&body.plan)?;
    let current = current_subscription(&state, auth.account.id).await?;
    let provider = current
        .provider
        .clone()
        .unwrap_or_else(|| "mock".to_string());
    if plan == current.plan {
        return Ok(json_response(
            StatusCode::OK,
            json!({ "subscription": subscription_json(&current) }),
            &[],
        ));
    }
    // Mock (dev) switches immediately. On a real provider an upgrade goes
    // through checkout (payment first) and a downgrade to free takes
    // effect at period end; data is never deleted either way.
    if provider == "mock" {
        if !provider_enabled(&state, "mock") {
            return Err(billing_not_configured());
        }
        let subscription = apply_plan(
            &state,
            auth.account.id,
            &plan,
            Some("mock".to_string()),
            None,
            None,
            "active",
            false,
        )
        .await?;
        return Ok(json_response(
            StatusCode::OK,
            json!({ "subscription": subscription_json(&subscription) }),
            &[],
        ));
    }
    if plan == "free" {
        return cancel_subscription_inner(&state, auth.account.id).await;
    }
    Err(ApiError::new(
        StatusCode::CONFLICT,
        "checkout_required",
        "Plan upgrades on this provider go through checkout.",
    ))
}

async fn cancel_subscription(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    cancel_subscription_inner(&state, auth.account.id).await
}

/// Cancel auto-renewal: provider first (so a failed provider call leaves
/// local state untouched), then local flag. Access runs to period end.
async fn cancel_subscription_inner(state: &AppState, account_id: Uuid) -> ApiResult<Response> {
    let mut subscription = current_subscription(state, account_id).await?;
    if let (Some(provider), Some(reference)) = (
        subscription.provider.clone(),
        subscription.provider_ref.clone(),
    ) {
        match provider.as_str() {
            "stripe" if provider_enabled(state, "stripe") => {
                stripe_cancel_at_period_end(state, &reference).await?;
            }
            "paddle" if provider_enabled(state, "paddle") => {
                paddle_cancel(state, &reference).await?;
            }
            _ => {}
        }
    }
    subscription.cancel_at_period_end = true;
    if subscription.plan == "free" {
        subscription.status = "canceled".to_string();
    }
    subscription.updated_at = Utc::now();
    let subscription = state.store.upsert_subscription(subscription).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "subscription": subscription_json(&subscription) }),
        &[],
    ))
}

async fn list_receipts(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let receipts = state.store.list_receipts(auth.account.id).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "receipts": receipts.iter().map(receipt_json).collect::<Vec<_>>() }),
        &[],
    ))
}

// ---- provider API calls -----------------------------------------------------

fn http_client() -> ApiResult<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|_| provider_error())
}

async fn stripe_create_checkout(
    state: &AppState,
    checkout: &CheckoutSession,
) -> ApiResult<(Option<String>, Option<String>)> {
    let billing = &state.config.billing;
    let secret = billing.stripe_secret_key.as_deref().unwrap_or_default();
    let amount = checkout.amount.unwrap_or_default().to_string();
    let currency = checkout
        .currency
        .clone()
        .unwrap_or_else(|| "USD".into())
        .to_ascii_lowercase();
    let product = format!("DiffViet {}", checkout.plan);
    let response = http_client()?
        .post(format!("{}/v1/checkout/sessions", billing.stripe_api_base))
        .bearer_auth(secret)
        .header("Idempotency-Key", checkout.id.to_string())
        .form(&[
            ("mode", "subscription"),
            ("success_url", billing.success_url.as_str()),
            ("cancel_url", billing.cancel_url.as_str()),
            ("client_reference_id", &checkout.account_id.to_string()),
            ("metadata[account_id]", &checkout.account_id.to_string()),
            ("metadata[plan]", checkout.plan.as_str()),
            ("metadata[checkout_id]", &checkout.id.to_string()),
            (
                "subscription_data[metadata][account_id]",
                &checkout.account_id.to_string(),
            ),
            ("subscription_data[metadata][plan]", checkout.plan.as_str()),
            ("line_items[0][quantity]", "1"),
            ("line_items[0][price_data][currency]", currency.as_str()),
            ("line_items[0][price_data][unit_amount]", amount.as_str()),
            ("line_items[0][price_data][recurring][interval]", "month"),
            (
                "line_items[0][price_data][product_data][name]",
                product.as_str(),
            ),
        ])
        .send()
        .await
        .map_err(|_| provider_error())?;
    if !response.status().is_success() {
        tracing::warn!(
            provider = "stripe",
            status = response.status().as_u16(),
            "checkout create failed"
        );
        return Err(provider_error());
    }
    let body: Value = response.json().await.map_err(|_| provider_error())?;
    Ok((
        body.get("id")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
        body.get("url")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
    ))
}

async fn stripe_cancel_at_period_end(state: &AppState, subscription_ref: &str) -> ApiResult<()> {
    let billing = &state.config.billing;
    let response = http_client()?
        .post(format!(
            "{}/v1/subscriptions/{}",
            billing.stripe_api_base, subscription_ref
        ))
        .bearer_auth(billing.stripe_secret_key.as_deref().unwrap_or_default())
        .form(&[("cancel_at_period_end", "true")])
        .send()
        .await
        .map_err(|_| provider_error())?;
    if !response.status().is_success() {
        tracing::warn!(
            provider = "stripe",
            status = response.status().as_u16(),
            "cancel failed"
        );
        return Err(provider_error());
    }
    Ok(())
}

async fn paddle_create_checkout(
    state: &AppState,
    checkout: &CheckoutSession,
) -> ApiResult<(Option<String>, Option<String>)> {
    let billing = &state.config.billing;
    let price_id = if checkout.plan == "team" {
        billing.paddle_price_team_id.clone()
    } else {
        billing.paddle_price_pro_id.clone()
    }
    .ok_or_else(billing_not_configured)?;
    let response = http_client()?
        .post(format!("{}/transactions", billing.paddle_api_base))
        .bearer_auth(billing.paddle_api_key.as_deref().unwrap_or_default())
        .json(&json!({
            "items": [{ "price_id": price_id, "quantity": 1 }],
            "collection_mode": "automatic",
            "custom_data": {
                "account_id": checkout.account_id.to_string(),
                "plan": checkout.plan,
                "checkout_id": checkout.id.to_string(),
            },
        }))
        .send()
        .await
        .map_err(|_| provider_error())?;
    if !response.status().is_success() {
        tracing::warn!(
            provider = "paddle",
            status = response.status().as_u16(),
            "checkout create failed"
        );
        return Err(provider_error());
    }
    let body: Value = response.json().await.map_err(|_| provider_error())?;
    let data = body.get("data").cloned().unwrap_or(Value::Null);
    Ok((
        data.get("id")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
        data.pointer("/checkout/url")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
    ))
}

async fn paddle_cancel(state: &AppState, subscription_ref: &str) -> ApiResult<()> {
    let billing = &state.config.billing;
    let response = http_client()?
        .post(format!(
            "{}/subscriptions/{}/cancel",
            billing.paddle_api_base, subscription_ref
        ))
        .bearer_auth(billing.paddle_api_key.as_deref().unwrap_or_default())
        .json(&json!({ "effective_from": "next_billing_period" }))
        .send()
        .await
        .map_err(|_| provider_error())?;
    if !response.status().is_success() {
        tracing::warn!(
            provider = "paddle",
            status = response.status().as_u16(),
            "cancel failed"
        );
        return Err(provider_error());
    }
    Ok(())
}

// ---- VietQR EMVCo payload ---------------------------------------------------

fn tlv(id: &str, value: &str) -> String {
    format!("{id}{:02}{value}", value.len())
}

/// CRC-16/CCITT-FALSE as required by EMVCo (field 63).
pub fn crc16_ccitt(data: &str) -> String {
    let mut crc: u16 = 0xFFFF;
    for byte in data.bytes() {
        crc ^= (byte as u16) << 8;
        for _ in 0..8 {
            crc = if crc & 0x8000 != 0 {
                (crc << 1) ^ 0x1021
            } else {
                crc << 1
            };
        }
    }
    format!("{crc:04X}")
}

/// NAPAS VietQR payload: dynamic QR, amount + unique content embedded so
/// the transfer is reconcilable without manual matching.
pub fn vietqr_payload(bank_bin: &str, account_no: &str, amount: i64, content: &str) -> String {
    let beneficiary = format!("{}{}", tlv("00", bank_bin), tlv("01", account_no));
    let merchant = format!(
        "{}{}{}",
        tlv("00", "A000000727"),
        tlv("01", &beneficiary),
        tlv("02", "QRIBFTTA")
    );
    let mut payload = String::new();
    payload.push_str(&tlv("00", "01"));
    payload.push_str(&tlv("01", "12"));
    payload.push_str(&tlv("38", &merchant));
    payload.push_str(&tlv("53", "704"));
    payload.push_str(&tlv("54", &amount.to_string()));
    payload.push_str(&tlv("58", "VN"));
    payload.push_str(&tlv("62", &tlv("08", content)));
    payload.push_str("6304");
    let crc = crc16_ccitt(&payload);
    payload.push_str(&crc);
    payload
}

// ---- webhooks ---------------------------------------------------------------

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MockWebhookRequest {
    provider_event_id: String,
    event_kind: String,
    account_id: Option<Uuid>,
    plan: Option<String>,
}

/// Legacy mock webhook (dev only): unsigned by design, mock provider only.
async fn webhook_mock(
    State(state): State<AppState>,
    AppJson(body): AppJson<MockWebhookRequest>,
) -> ApiResult<Response> {
    if !provider_enabled(&state, "mock") {
        return Err(billing_not_configured());
    }
    if body.provider_event_id.trim().is_empty() || body.event_kind.trim().is_empty() {
        return Err(ApiError::validation(
            "providerEventId and eventKind are required.",
        ));
    }
    let inserted = record_event(
        &state,
        "mock",
        &body.provider_event_id,
        body.account_id,
        &body.event_kind,
    )
    .await?;
    if inserted {
        if let (Some(account_id), Some(plan)) = (body.account_id, &body.plan) {
            if body.event_kind.starts_with("subscription.") {
                if let Ok(plan) = validate_any_plan(plan) {
                    let _ = apply_plan(
                        &state,
                        account_id,
                        &plan,
                        Some("mock".to_string()),
                        None,
                        None,
                        "active",
                        false,
                    )
                    .await;
                }
            }
        }
    }
    Ok(webhook_ok(inserted))
}

fn webhook_ok(processed: bool) -> Response {
    json_response(
        StatusCode::OK,
        json!({ "status": "ok", "processed": processed, "duplicate": !processed }),
        &[],
    )
}

async fn record_event(
    state: &AppState,
    provider: &str,
    event_id: &str,
    account_id: Option<Uuid>,
    kind: &str,
) -> ApiResult<bool> {
    state
        .store
        .record_billing_event(BillingEvent {
            id: Uuid::new_v4(),
            provider: provider.to_string(),
            provider_event_id: event_id.to_string(),
            account_id,
            event_kind: kind.to_string(),
            processed_at: Utc::now(),
        })
        .await
}

fn signature_invalid() -> ApiError {
    ApiError::new(
        StatusCode::UNAUTHORIZED,
        "webhook_signature_invalid",
        "Webhook signature verification failed.",
    )
}

/// Parse `t=<ts>,v1=<hex>` style headers (Stripe) / `ts=<ts>;h1=<hex>`
/// (Paddle) into (timestamp, signature).
fn parse_signature_header(raw: &str, ts_key: &str, sig_key: &str) -> Option<(i64, String)> {
    let mut timestamp = None;
    let mut signature = None;
    for part in raw.split([',', ';']) {
        let (key, value) = part.trim().split_once('=')?;
        if key == ts_key {
            timestamp = value.parse::<i64>().ok();
        } else if key == sig_key && signature.is_none() {
            signature = Some(value.to_string());
        }
    }
    Some((timestamp?, signature?))
}

fn verify_timed_hmac(
    secret: &str,
    header: &str,
    ts_key: &str,
    sig_key: &str,
    body: &[u8],
) -> ApiResult<()> {
    let (timestamp, presented) =
        parse_signature_header(header, ts_key, sig_key).ok_or_else(signature_invalid)?;
    if (Utc::now().timestamp() - timestamp).abs() > WEBHOOK_TOLERANCE_SECS {
        return Err(signature_invalid());
    }
    let mut signed = format!("{timestamp}.").into_bytes();
    if ts_key == "ts" {
        // Paddle signs "<ts>:<body>".
        signed = format!("{timestamp}:").into_bytes();
    }
    signed.extend_from_slice(body);
    let expected = hmac_sha256_hex(secret.as_bytes(), &signed);
    if constant_time_eq(&expected, &presented.to_ascii_lowercase()) {
        Ok(())
    } else {
        Err(signature_invalid())
    }
}

fn str_field<'a>(value: &'a Value, path: &str) -> Option<&'a str> {
    value.pointer(path).and_then(|v| v.as_str())
}

fn uuid_field(value: &Value, path: &str) -> Option<Uuid> {
    str_field(value, path).and_then(|s| Uuid::parse_str(s).ok())
}

fn ts_field(value: &Value, path: &str) -> Option<DateTime<Utc>> {
    value
        .pointer(path)
        .and_then(|v| v.as_i64())
        .and_then(|secs| Utc.timestamp_opt(secs, 0).single())
}

fn rfc3339_field(value: &Value, path: &str) -> Option<DateTime<Utc>> {
    str_field(value, path)
        .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
        .map(|dt| dt.with_timezone(&Utc))
}

/// Signed provider webhooks: stripe | paddle | vietqr (generic HMAC).
async fn webhook_provider(
    State(state): State<AppState>,
    Path(provider): Path<String>,
    headers: HeaderMap,
    body: Bytes,
) -> ApiResult<Response> {
    if body.len() > 1_000_000 {
        return Err(ApiError::payload_too_large("Webhook body is too large."));
    }
    match provider.as_str() {
        "stripe" => webhook_stripe(&state, &headers, &body).await,
        "paddle" => webhook_paddle(&state, &headers, &body).await,
        "vietqr" => webhook_vietqr(&state, &headers, &body).await,
        _ => Err(ApiError::not_found(
            "webhook_provider_not_supported",
            "Webhook provider must be stripe, paddle or vietqr.",
        )),
    }
}

async fn webhook_stripe(state: &AppState, headers: &HeaderMap, body: &[u8]) -> ApiResult<Response> {
    if !provider_enabled(state, "stripe") {
        return Err(billing_not_configured());
    }
    let secret = state
        .config
        .billing
        .stripe_webhook_secret
        .as_deref()
        .unwrap_or_default();
    let header = headers
        .get("stripe-signature")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    verify_timed_hmac(secret, header, "t", "v1", body)?;
    let event: Value = serde_json::from_slice(body)
        .map_err(|_| ApiError::validation("Webhook body must be JSON."))?;
    let event_id = str_field(&event, "/id").unwrap_or_default().to_string();
    let kind = str_field(&event, "/type").unwrap_or_default().to_string();
    if event_id.is_empty() || kind.is_empty() {
        return Err(ApiError::validation("Webhook event id/type required."));
    }
    let object = event
        .pointer("/data/object")
        .cloned()
        .unwrap_or(Value::Null);
    let account_id = uuid_field(&object, "/metadata/account_id")
        .or_else(|| uuid_field(&object, "/client_reference_id"));
    let inserted = record_event(state, "stripe", &event_id, account_id, &kind).await?;
    if !inserted {
        return Ok(webhook_ok(false));
    }
    match kind.as_str() {
        "checkout.session.completed" => {
            if let Some(checkout) = find_checkout(state, "stripe", &object).await? {
                let subscription_ref = str_field(&object, "/subscription").map(|s| s.to_string());
                let _ = complete_checkout(
                    state,
                    checkout,
                    str_field(&object, "/id").map(|s| s.to_string()),
                    subscription_ref,
                    None,
                )
                .await;
            }
        }
        "invoice.paid" | "invoice.payment_succeeded" => {
            // The first invoice (subscription_create) is already covered
            // by checkout.session.completed; only cycle invoices renew.
            if str_field(&object, "/billing_reason") != Some("subscription_create") {
                renew_from_invoice(state, "stripe", &object).await?;
            }
        }
        "invoice.payment_failed" => {
            if let Some(sub) =
                subscription_from_ref(state, "stripe", &object, "/subscription").await?
            {
                let _ = apply_plan(
                    state,
                    sub.account_id,
                    &sub.plan.clone(),
                    Some("stripe".into()),
                    sub.provider_ref.clone(),
                    sub.current_period_end,
                    "past_due",
                    sub.cancel_at_period_end,
                )
                .await;
            }
        }
        "customer.subscription.updated" => {
            if let Some(sub) = subscription_from_ref(state, "stripe", &object, "/id").await? {
                let cancel = object
                    .get("cancel_at_period_end")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(sub.cancel_at_period_end);
                let status = match str_field(&object, "/status") {
                    Some("past_due") => "past_due",
                    Some("canceled") => "canceled",
                    _ => "active",
                };
                let plan = str_field(&object, "/metadata/plan")
                    .and_then(|p| validate_any_plan(p).ok())
                    .unwrap_or_else(|| sub.plan.clone());
                let _ = apply_plan(
                    state,
                    sub.account_id,
                    &plan,
                    Some("stripe".into()),
                    sub.provider_ref.clone(),
                    ts_field(&object, "/current_period_end").or(sub.current_period_end),
                    status,
                    cancel,
                )
                .await;
            }
        }
        "customer.subscription.deleted" => {
            if let Some(sub) = subscription_from_ref(state, "stripe", &object, "/id").await? {
                let _ = apply_plan(
                    state,
                    sub.account_id,
                    "free",
                    Some("stripe".into()),
                    sub.provider_ref.clone(),
                    None,
                    "canceled",
                    true,
                )
                .await;
            }
        }
        _ => {}
    }
    Ok(webhook_ok(true))
}

async fn find_checkout(
    state: &AppState,
    provider: &str,
    object: &Value,
) -> ApiResult<Option<CheckoutSession>> {
    if let Some(id) = uuid_field(object, "/metadata/checkout_id")
        .or_else(|| uuid_field(object, "/custom_data/checkout_id"))
    {
        if let Some(checkout) = state.store.get_checkout_by_id(id).await? {
            return Ok(Some(checkout));
        }
    }
    if let Some(reference) = str_field(object, "/id") {
        return state
            .store
            .get_checkout_by_provider_ref(provider, reference)
            .await;
    }
    Ok(None)
}

async fn subscription_from_ref(
    state: &AppState,
    provider: &str,
    object: &Value,
    path: &str,
) -> ApiResult<Option<Subscription>> {
    match str_field(object, path) {
        Some(reference) => {
            state
                .store
                .get_subscription_by_provider_ref(provider, reference)
                .await
        }
        None => Ok(None),
    }
}

/// Renewal: extend the period and issue an idempotent receipt.
async fn renew_from_invoice(state: &AppState, provider: &str, object: &Value) -> ApiResult<()> {
    let Some(sub) = subscription_from_ref(state, provider, object, "/subscription").await? else {
        return Ok(());
    };
    let period_end = ts_field(object, "/lines/data/0/period/end")
        .or_else(|| {
            sub.current_period_end
                .map(|end| end.max(Utc::now()) + Duration::days(30))
        })
        .or_else(|| Some(Utc::now() + Duration::days(30)));
    let plan = sub.plan.clone();
    apply_plan(
        state,
        sub.account_id,
        &plan,
        Some(provider.to_string()),
        sub.provider_ref.clone(),
        period_end,
        "active",
        sub.cancel_at_period_end,
    )
    .await?;
    let amount = object.get("amount_paid").and_then(|v| v.as_i64());
    let currency = str_field(object, "/currency").map(|c| c.to_ascii_uppercase());
    issue_receipt(
        state,
        sub.account_id,
        None,
        &plan,
        provider,
        amount,
        currency,
        str_field(object, "/id").map(|s| s.to_string()),
    )
    .await?;
    Ok(())
}

async fn webhook_paddle(state: &AppState, headers: &HeaderMap, body: &[u8]) -> ApiResult<Response> {
    if !provider_enabled(state, "paddle") {
        return Err(billing_not_configured());
    }
    let secret = state
        .config
        .billing
        .paddle_webhook_secret
        .as_deref()
        .unwrap_or_default();
    let header = headers
        .get("paddle-signature")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    verify_timed_hmac(secret, header, "ts", "h1", body)?;
    let event: Value = serde_json::from_slice(body)
        .map_err(|_| ApiError::validation("Webhook body must be JSON."))?;
    let event_id = str_field(&event, "/event_id")
        .unwrap_or_default()
        .to_string();
    let kind = str_field(&event, "/event_type")
        .unwrap_or_default()
        .to_string();
    if event_id.is_empty() || kind.is_empty() {
        return Err(ApiError::validation("Webhook event id/type required."));
    }
    let data = event.get("data").cloned().unwrap_or(Value::Null);
    let account_id = uuid_field(&data, "/custom_data/account_id");
    let inserted = record_event(state, "paddle", &event_id, account_id, &kind).await?;
    if !inserted {
        return Ok(webhook_ok(false));
    }
    match kind.as_str() {
        "transaction.completed" => {
            let pending_checkout = find_checkout(state, "paddle", &data)
                .await?
                .filter(|checkout| checkout.status == "pending");
            if let Some(checkout) = pending_checkout {
                let subscription_ref = str_field(&data, "/subscription_id").map(|s| s.to_string());
                let _ = complete_checkout(
                    state,
                    checkout,
                    str_field(&data, "/id").map(|s| s.to_string()),
                    subscription_ref,
                    rfc3339_field(&data, "/billing_period/ends_at"),
                )
                .await;
            } else if let Some(sub) =
                subscription_from_ref(state, "paddle", &data, "/subscription_id").await?
            {
                // Renewal transaction for an existing subscription.
                let plan = sub.plan.clone();
                let period_end = rfc3339_field(&data, "/billing_period/ends_at").or_else(|| {
                    sub.current_period_end
                        .map(|end| end.max(Utc::now()) + Duration::days(30))
                });
                apply_plan(
                    state,
                    sub.account_id,
                    &plan,
                    Some("paddle".into()),
                    sub.provider_ref.clone(),
                    period_end,
                    "active",
                    sub.cancel_at_period_end,
                )
                .await?;
                let amount = data
                    .pointer("/details/totals/grand_total")
                    .and_then(|v| v.as_str())
                    .and_then(|s| s.parse::<i64>().ok());
                issue_receipt(
                    state,
                    sub.account_id,
                    None,
                    &plan,
                    "paddle",
                    amount,
                    str_field(&data, "/currency_code").map(|c| c.to_string()),
                    str_field(&data, "/id").map(|s| s.to_string()),
                )
                .await?;
            }
        }
        "subscription.updated" | "subscription.activated" => {
            if let Some(sub) = subscription_from_ref(state, "paddle", &data, "/id").await? {
                let cancel = data
                    .pointer("/scheduled_change/action")
                    .and_then(|v| v.as_str())
                    == Some("cancel");
                let plan = str_field(&data, "/custom_data/plan")
                    .and_then(|p| validate_any_plan(p).ok())
                    .unwrap_or_else(|| sub.plan.clone());
                let _ = apply_plan(
                    state,
                    sub.account_id,
                    &plan,
                    Some("paddle".into()),
                    sub.provider_ref.clone(),
                    rfc3339_field(&data, "/current_billing_period/ends_at")
                        .or(sub.current_period_end),
                    "active",
                    cancel,
                )
                .await;
            }
        }
        "subscription.canceled" => {
            if let Some(sub) = subscription_from_ref(state, "paddle", &data, "/id").await? {
                let _ = apply_plan(
                    state,
                    sub.account_id,
                    "free",
                    Some("paddle".into()),
                    sub.provider_ref.clone(),
                    None,
                    "canceled",
                    true,
                )
                .await;
            }
        }
        "subscription.past_due" => {
            if let Some(sub) = subscription_from_ref(state, "paddle", &data, "/id").await? {
                let _ = apply_plan(
                    state,
                    sub.account_id,
                    &sub.plan.clone(),
                    Some("paddle".into()),
                    sub.provider_ref.clone(),
                    sub.current_period_end,
                    "past_due",
                    sub.cancel_at_period_end,
                )
                .await;
            }
        }
        _ => {}
    }
    Ok(webhook_ok(true))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct VietQrConfirmRequest {
    payment_ref: String,
    amount: Option<i64>,
    event_id: Option<String>,
}

/// Confirm a VietQR transfer by its unique content. Amount, when given,
/// must match the checkout exactly — a partial/wrong transfer never
/// activates a plan.
async fn confirm_vietqr(
    state: &AppState,
    payment_ref: &str,
    amount: Option<i64>,
) -> ApiResult<(Subscription, Option<BillingReceipt>)> {
    let checkout = state
        .store
        .get_checkout_by_payment_ref(payment_ref.trim())
        .await?
        .ok_or_else(|| {
            ApiError::not_found(
                "checkout_not_found",
                "No checkout with that payment reference.",
            )
        })?;
    if checkout.provider != "vietqr" {
        return Err(ApiError::validation(
            "Payment reference is not a VietQR checkout.",
        ));
    }
    if let Some(amount) = amount {
        if checkout.amount != Some(amount) {
            return Err(ApiError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                "payment_amount_mismatch",
                "Transferred amount does not match the checkout amount.",
            ));
        }
    }
    complete_checkout(
        state,
        checkout,
        Some(format!("vietqr:{payment_ref}")),
        None,
        None,
    )
    .await
}

/// Generic signed webhook for a bank/aggregator integration:
/// `X-DiffViet-Signature: sha256=<HMAC-SHA256(VIETQR_WEBHOOK_SECRET, raw body)>`
/// with body `{eventId, paymentRef, amount}`.
async fn webhook_vietqr(state: &AppState, headers: &HeaderMap, body: &[u8]) -> ApiResult<Response> {
    if !provider_enabled(state, "vietqr") {
        return Err(billing_not_configured());
    }
    let Some(secret) = &state.config.billing.vietqr_webhook_secret else {
        return Err(billing_not_configured());
    };
    let presented = headers
        .get("x-diffviet-signature")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default()
        .trim()
        .strip_prefix("sha256=")
        .unwrap_or_default()
        .to_ascii_lowercase();
    let expected = hmac_sha256_hex(secret.as_bytes(), body);
    if presented.is_empty() || !constant_time_eq(&expected, &presented) {
        return Err(signature_invalid());
    }
    let payload: VietQrConfirmRequest = serde_json::from_slice(body)
        .map_err(|_| ApiError::validation("Webhook body must be JSON with paymentRef."))?;
    let event_id = payload
        .event_id
        .clone()
        .unwrap_or_else(|| format!("vietqr:{}", payload.payment_ref));
    let inserted = record_event(state, "vietqr", &event_id, None, "payment.confirmed").await?;
    if !inserted {
        return Ok(webhook_ok(false));
    }
    confirm_vietqr(state, &payload.payment_ref, payload.amount).await?;
    Ok(webhook_ok(true))
}

/// Admin confirmation after manually reconciling the bank statement.
/// Token: BILLING_ADMIN_TOKEN, falling back to ADMIN_CLEANUP_TOKEN.
async fn vietqr_admin_confirm(
    State(state): State<AppState>,
    headers: HeaderMap,
    AppJson(body): AppJson<VietQrConfirmRequest>,
) -> ApiResult<Response> {
    if !provider_enabled(&state, "vietqr") {
        return Err(billing_not_configured());
    }
    let expected = state
        .config
        .billing
        .admin_token
        .clone()
        .or_else(|| state.config.admin_cleanup_token.clone())
        .ok_or_else(billing_not_configured)?;
    let presented = headers
        .get("x-admin-token")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    if presented.is_empty() || !constant_time_eq(presented, &expected) {
        return Err(ApiError::forbidden());
    }
    let (subscription, receipt) = confirm_vietqr(&state, &body.payment_ref, body.amount).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({
            "subscription": subscription_json(&subscription),
            "receipt": receipt.as_ref().map(receipt_json),
        }),
        &[],
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vietqr_payload_emvco_shape_and_crc() {
        let payload = vietqr_payload("970422", "0123456789", 79_000, "DVABC123");
        assert!(payload.starts_with("00020101021238"));
        assert!(payload.contains("A000000727"));
        assert!(payload.contains("970422"));
        assert!(payload.contains("5303704"));
        assert!(payload.contains("540579000"));
        assert!(payload.contains("5802VN"));
        assert!(payload.contains("DVABC123"));
        // Trailing CRC verifies against the payload body + "6304".
        let (body, crc) = payload.split_at(payload.len() - 4);
        assert_eq!(crc16_ccitt(body), crc);
    }

    #[test]
    fn crc16_known_vector() {
        // CRC-16/CCITT-FALSE of "123456789" is 0x29B1.
        assert_eq!(crc16_ccitt("123456789"), "29B1");
    }

    #[test]
    fn signature_header_parsing() {
        let (ts, sig) = parse_signature_header("t=123,v1=abc,v0=zzz", "t", "v1").unwrap();
        assert_eq!((ts, sig.as_str()), (123, "abc"));
        let (ts, sig) = parse_signature_header("ts=456;h1=def", "ts", "h1").unwrap();
        assert_eq!((ts, sig.as_str()), (456, "def"));
        assert!(parse_signature_header("garbage", "t", "v1").is_none());
    }
}
