//! Billing module frame. Pricing and the real payment provider are NOT
//! decided yet: plans expose `price: null, priceStatus: "not_decided"`, and
//! checkout only works with PAYMENT_PROVIDER=mock (otherwise 503
//! billing_not_configured). Downgrading never deletes user data.

use axum::extract::{Path, State};
use axum::http::{HeaderMap, Method, StatusCode};
use axum::response::Response;
use axum::routing::{get, post};
use axum::Router;
use chrono::{Duration, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::config::PlanLimits;
use crate::error::{ApiError, ApiResult};
use crate::models::{BillingEvent, BillingReceipt, CheckoutSession, Subscription};
use crate::{
    authenticate, ensure_account_defaults, free_subscription_json, json_response,
    subscription_json, AppJson, AppState,
};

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
        .route(
            "/api/v1/billing/checkout/{id}/confirm",
            post(confirm_checkout),
        )
        .route("/api/v1/billing/receipts", get(list_receipts))
        .route("/api/v1/billing/webhook", post(webhook))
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
    let plan = |name: &str, limits: &PlanLimits| {
        json!({
            "plan": name,
            "price": Value::Null,
            "currency": Value::Null,
            "priceStatus": "not_decided",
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
            "priceStatus": "not_decided",
            "paymentProvider": state.config.payment_provider,
        }),
        &[],
    )
}

fn require_mock(state: &AppState) -> ApiResult<()> {
    if state.config.payment_provider.as_deref() == Some("mock") {
        Ok(())
    } else {
        Err(ApiError::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "billing_not_configured",
            "Billing is not configured. No payment provider has been decided yet.",
        ))
    }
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

async fn apply_plan(
    state: &AppState,
    account_id: Uuid,
    plan: &str,
    provider: Option<String>,
) -> ApiResult<Subscription> {
    let mut subscription = current_subscription(state, account_id).await?;
    let now = Utc::now();
    subscription.plan = plan.to_string();
    subscription.status = "active".to_string();
    subscription.provider = provider;
    subscription.cancel_at_period_end = false;
    subscription.current_period_end = if plan == "free" {
        None
    } else {
        Some(now + Duration::days(30))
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

async fn create_checkout(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    AppJson(body): AppJson<PlanRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    require_mock(&state)?;
    let plan = validate_paid_plan(&body.plan)?;
    let now = Utc::now();
    let checkout = state
        .store
        .create_checkout(CheckoutSession {
            id: Uuid::new_v4(),
            account_id: auth.account.id,
            plan,
            provider: "mock".to_string(),
            status: "pending".to_string(),
            created_at: now,
            updated_at: now,
        })
        .await?;
    Ok(json_response(
        StatusCode::CREATED,
        json!({
            "id": checkout.id,
            "plan": checkout.plan,
            "provider": checkout.provider,
            "status": checkout.status,
            "price": Value::Null,
            "priceStatus": "not_decided",
            "confirmPath": format!("/api/v1/billing/checkout/{}/confirm", checkout.id),
            "createdAt": checkout.created_at,
        }),
        &[],
    ))
}

fn receipt_json(receipt: &BillingReceipt) -> Value {
    json!({
        "id": receipt.id,
        "checkoutId": receipt.checkout_id,
        "plan": receipt.plan,
        "provider": receipt.provider,
        "amount": receipt.amount,
        "currency": receipt.currency,
        "status": receipt.status,
        "createdAt": receipt.created_at,
    })
}

async fn confirm_checkout(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<Uuid>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    require_mock(&state)?;
    let mut checkout = state
        .store
        .get_checkout(id, auth.account.id)
        .await?
        .ok_or_else(|| {
            ApiError::not_found("checkout_not_found", "Checkout session does not exist.")
        })?;
    if checkout.status == "completed" {
        // Idempotent confirm: return the existing subscription + receipt.
        let subscription = current_subscription(&state, auth.account.id).await?;
        let receipt = state.store.get_receipt_by_checkout(checkout.id).await?;
        return Ok(json_response(
            StatusCode::OK,
            json!({
                "checkout": { "id": checkout.id, "plan": checkout.plan, "status": checkout.status },
                "subscription": subscription_json(&subscription),
                "receipt": receipt.as_ref().map(receipt_json),
            }),
            &[],
        ));
    }
    if checkout.status != "pending" {
        return Err(ApiError::conflict(
            "checkout_not_pending",
            "Checkout session is no longer pending.",
        ));
    }
    checkout.status = "completed".to_string();
    checkout.updated_at = Utc::now();
    let checkout = state.store.update_checkout(checkout).await?;
    let subscription = apply_plan(
        &state,
        auth.account.id,
        &checkout.plan,
        Some("mock".to_string()),
    )
    .await?;
    let receipt = state
        .store
        .create_receipt(BillingReceipt {
            id: Uuid::new_v4(),
            account_id: auth.account.id,
            checkout_id: Some(checkout.id),
            plan: checkout.plan.clone(),
            provider: "mock".to_string(),
            amount: None,
            currency: None,
            status: "paid".to_string(),
            created_at: Utc::now(),
        })
        .await?;
    Ok(json_response(
        StatusCode::OK,
        json!({
            "checkout": { "id": checkout.id, "plan": checkout.plan, "status": checkout.status },
            "subscription": subscription_json(&subscription),
            "receipt": receipt_json(&receipt),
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
    require_mock(&state)?;
    let plan = validate_any_plan(&body.plan)?;
    // Upgrade/downgrade in the mock frame. Downgrading never deletes
    // shares or history; quotas simply apply to new creations.
    let subscription = apply_plan(&state, auth.account.id, &plan, Some("mock".to_string())).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "subscription": subscription_json(&subscription) }),
        &[],
    ))
}

async fn cancel_subscription(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let mut subscription = current_subscription(&state, auth.account.id).await?;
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

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WebhookRequest {
    provider_event_id: String,
    event_kind: String,
    account_id: Option<Uuid>,
    plan: Option<String>,
}

async fn webhook(
    State(state): State<AppState>,
    AppJson(body): AppJson<WebhookRequest>,
) -> ApiResult<Response> {
    // A real provider (and its signature scheme) is not decided yet, so
    // only the mock provider accepts webhook-shaped events, idempotently.
    require_mock(&state)?;
    if body.provider_event_id.trim().is_empty() || body.event_kind.trim().is_empty() {
        return Err(ApiError::validation(
            "providerEventId and eventKind are required.",
        ));
    }
    let inserted = state
        .store
        .record_billing_event(BillingEvent {
            id: Uuid::new_v4(),
            provider: "mock".to_string(),
            provider_event_id: body.provider_event_id.clone(),
            account_id: body.account_id,
            event_kind: body.event_kind.clone(),
            processed_at: Utc::now(),
        })
        .await?;
    if inserted {
        if let (Some(account_id), Some(plan)) = (body.account_id, &body.plan) {
            if body.event_kind.starts_with("subscription.") {
                if let Ok(plan) = validate_any_plan(plan) {
                    let _ = apply_plan(&state, account_id, &plan, Some("mock".to_string())).await;
                }
            }
        }
    }
    Ok(json_response(
        StatusCode::OK,
        json!({
            "status": "ok",
            "processed": inserted,
            "duplicate": !inserted,
        }),
        &[],
    ))
}
