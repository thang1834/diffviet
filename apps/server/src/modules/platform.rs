//! Platform module: health, version, dev outbox, expired-data cleanup.

use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;
use axum::routing::{get, post};
use axum::Router;
use chrono::Utc;
use serde_json::json;

use crate::error::{ApiError, ApiResult};
use crate::security::constant_time_eq;
use crate::{json_response, AppState};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/health", get(health))
        .route("/api/v1/version", get(version))
        .route("/api/v1/dev/outbox", get(dev_outbox))
        .route("/api/v1/admin/cleanup-expired", post(cleanup_expired))
}

async fn health() -> Response {
    json_response(StatusCode::OK, json!({ "status": "ok" }), &[])
}

async fn version() -> Response {
    json_response(
        StatusCode::OK,
        json!({
            "version": "1.0.0",
            "apiVersion": "v1",
            "phase": 4,
            "service": "diffviet-server",
        }),
        &[],
    )
}

/// Development-only mail outbox. In any other environment this route
/// behaves as if it did not exist; tokens are never exposed in production.
async fn dev_outbox(State(state): State<AppState>) -> ApiResult<Response> {
    if !state.config.app_env.is_development() {
        return Err(ApiError::not_found(
            "not_found",
            "The requested resource does not exist.",
        ));
    }
    Ok(json_response(
        StatusCode::OK,
        json!({ "messages": state.outbox.messages() }),
        &[],
    ))
}

async fn cleanup_expired(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Response> {
    let Some(expected) = &state.config.admin_cleanup_token else {
        return Err(ApiError::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "admin_not_configured",
            "Admin cleanup is not configured.",
        ));
    };
    let presented = headers
        .get("x-admin-token")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    if presented.is_empty() || !constant_time_eq(presented, expected) {
        return Err(ApiError::forbidden());
    }
    let counts = state.store.cleanup_expired(Utc::now()).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({
            "sharesDeleted": counts.shares_deleted,
            "sessionsDeleted": counts.sessions_deleted,
            "authTokensDeleted": counts.auth_tokens_deleted,
        }),
        &[],
    ))
}
