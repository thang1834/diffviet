//! DiffViet phase-4 backend: modular monolith (identity, share, history,
//! billing, platform) over Axum + Tokio + sqlx/PostgreSQL.
//!
//! Privacy boundary: the server stores accounts, metadata and
//! client-encrypted blobs only. It never receives plaintext diff content
//! or share decryption keys (those stay in the URL fragment).

pub mod config;
pub mod error;
pub mod mailer;
pub mod models;
pub mod modules;
pub mod security;
pub mod store;

use std::sync::Arc;
use std::time::Instant;

use axum::extract::{DefaultBodyLimit, FromRequest, Request};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::{Json, Router};
use chrono::{Duration, Utc};
use serde::de::DeserializeOwned;
use serde_json::{json, Value};
use tower_http::cors::{AllowOrigin, CorsLayer};
use uuid::Uuid;

use config::{Config, MailProvider};
use error::{ApiError, ApiResult, REQUEST_ID};
use mailer::{DevOutbox, Mailer, SmtpMailer};
use models::{Account, AccountSettings, Session, Subscription};
use security::{
    bearer_token, build_cookie, clear_cookie, constant_time_eq, cookie_value, hash_token,
    is_mutating, random_token, RateLimiter, ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE,
};
use store::{InMemoryStore, PgStore, Store};

#[derive(Clone)]
pub struct AppState {
    pub config: Arc<Config>,
    pub store: Arc<dyn Store>,
    pub mailer: Arc<dyn Mailer>,
    pub outbox: Arc<DevOutbox>,
    pub limiter: Arc<RateLimiter>,
}

impl AppState {
    pub fn with_store(config: Config, store: Arc<dyn Store>) -> ApiResult<Self> {
        let outbox = Arc::new(DevOutbox::new());
        let mailer: Arc<dyn Mailer> = match config.mail_provider {
            MailProvider::Dev => outbox.clone(),
            MailProvider::Smtp => Arc::new(SmtpMailer::from_config(&config)?),
        };
        Ok(AppState {
            config: Arc::new(config),
            store,
            mailer,
            outbox,
            limiter: Arc::new(RateLimiter::new()),
        })
    }

    /// In-memory state for dev/tests without a database.
    pub fn in_memory(config: Config) -> Self {
        AppState::with_store(config, Arc::new(InMemoryStore::new()))
            .expect("in-memory state must build")
    }

    /// Production/dev state from config: PostgreSQL when DATABASE_URL is
    /// set (migrations run on connect), otherwise an in-memory store with a
    /// loud warning (data does not survive a restart).
    pub async fn from_config(config: Config) -> ApiResult<Self> {
        match &config.database_url {
            Some(url) => {
                let store = PgStore::connect(url).await?;
                tracing::info!("connected to PostgreSQL, migrations applied");
                AppState::with_store(config, Arc::new(store))
            }
            None => {
                tracing::warn!(
                    "DATABASE_URL is not set: using in-memory store; all data is lost on restart"
                );
                Ok(AppState::in_memory(config))
            }
        }
    }
}

pub fn build_app(state: AppState) -> Router {
    let body_limit = state.config.body_limit_bytes;
    let cors = cors_layer(&state.config);
    Router::new()
        .merge(modules::platform::routes())
        .merge(modules::identity::routes())
        .merge(modules::share::routes())
        .merge(modules::history::routes())
        .merge(modules::billing::routes())
        .merge(modules::ai::routes())
        .merge(modules::phase4::routes())
        .fallback(not_found)
        .layer(DefaultBodyLimit::max(body_limit))
        .layer(cors)
        .layer(middleware::from_fn(request_context))
        .with_state(state)
}

async fn not_found() -> ApiError {
    ApiError::not_found("not_found", "The requested resource does not exist.")
}

fn cors_layer(config: &Config) -> CorsLayer {
    let origins: Vec<HeaderValue> = config
        .cors_allowed_origins
        .iter()
        .filter_map(|origin| origin.parse::<HeaderValue>().ok())
        .collect();
    CorsLayer::new()
        .allow_origin(AllowOrigin::list(origins))
        .allow_credentials(true)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PATCH,
            Method::PUT,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([
            axum::http::header::CONTENT_TYPE,
            axum::http::header::AUTHORIZATION,
            axum::http::HeaderName::from_static("x-csrf-token"),
            axum::http::HeaderName::from_static("x-share-password"),
            axum::http::HeaderName::from_static("x-request-id"),
            axum::http::HeaderName::from_static("x-admin-token"),
            axum::http::HeaderName::from_static("x-api-key"),
        ])
        .expose_headers([axum::http::HeaderName::from_static("x-request-id")])
}

/// Request-id propagation, security headers and metadata-only access logs.
/// The query string is never logged (OAuth codes / tokens can ride in it).
async fn request_context(request: Request, next: Next) -> Response {
    let request_id = request
        .headers()
        .get("x-request-id")
        .and_then(|v| v.to_str().ok())
        .filter(|v| {
            !v.is_empty()
                && v.len() <= 128
                && v.chars()
                    .all(|c| c.is_ascii_alphanumeric() || "-_".contains(c))
        })
        .map(|v| v.to_string())
        .unwrap_or_else(|| format!("req_{}", random_token()));
    let method = request.method().clone();
    let path = request.uri().path().to_string();
    let started = Instant::now();
    let mut response = REQUEST_ID
        .scope(request_id.clone(), async move { next.run(request).await })
        .await;
    let headers = response.headers_mut();
    if let Ok(value) = request_id.parse() {
        headers.insert("x-request-id", value);
    }
    headers.insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    headers.insert("x-frame-options", HeaderValue::from_static("DENY"));
    headers.insert("referrer-policy", HeaderValue::from_static("no-referrer"));
    headers.insert(
        "content-security-policy",
        HeaderValue::from_static("default-src 'none'; frame-ancestors 'none'"),
    );
    headers.insert("cache-control", HeaderValue::from_static("no-store"));
    tracing::info!(
        request_id = %request_id,
        method = %method,
        path = %path,
        status = response.status().as_u16(),
        duration_ms = started.elapsed().as_millis() as u64,
        "request completed"
    );
    response
}

/// JSON body extractor that maps every rejection into the stable error
/// format (validation_failed / payload_too_large) instead of plain text.
pub struct AppJson<T>(pub T);

impl<S, T> FromRequest<S> for AppJson<T>
where
    S: Send + Sync,
    T: DeserializeOwned,
{
    type Rejection = ApiError;

    async fn from_request(request: Request, state: &S) -> Result<Self, Self::Rejection> {
        match Json::<T>::from_request(request, state).await {
            Ok(Json(value)) => Ok(AppJson(value)),
            Err(rejection) => {
                let status = rejection.status();
                if status == StatusCode::PAYLOAD_TOO_LARGE {
                    Err(ApiError::payload_too_large("Request body is too large."))
                } else {
                    Err(ApiError::validation(
                        "Request body must be valid JSON with the expected fields.",
                    ))
                }
            }
        }
    }
}

/// Parse an optional JSON body (empty body -> None).
pub fn parse_optional_json<T: DeserializeOwned>(body: &[u8]) -> ApiResult<Option<T>> {
    if body.iter().all(|b| b.is_ascii_whitespace()) {
        return Ok(None);
    }
    serde_json::from_slice(body).map(Some).map_err(|_| {
        ApiError::validation("Request body must be valid JSON with the expected fields.")
    })
}

pub fn json_response(status: StatusCode, value: Value, cookies: &[String]) -> Response {
    let mut response = (status, Json(value)).into_response();
    for cookie in cookies {
        if let Ok(value) = cookie.parse::<HeaderValue>() {
            response
                .headers_mut()
                .append(axum::http::header::SET_COOKIE, value);
        }
    }
    response
}

// ---- authentication ------------------------------------------------------

pub struct AuthContext {
    pub account: Account,
    pub session: Session,
    pub via_bearer: bool,
}

/// Authenticate via `Authorization: Bearer <access token>` (no CSRF needed)
/// or the `dv_access` HttpOnly cookie. Mutating cookie-authenticated
/// requests must present `X-CSRF-Token` matching the `dv_csrf` cookie and
/// the session's stored CSRF hash.
pub async fn authenticate(
    state: &AppState,
    headers: &HeaderMap,
    method: &Method,
) -> ApiResult<AuthContext> {
    let (token, via_bearer) = match bearer_token(headers) {
        Some(token) => (token, true),
        None => match cookie_value(headers, ACCESS_COOKIE) {
            Some(token) => (token, false),
            None => return Err(ApiError::unauthenticated()),
        },
    };
    let session = state
        .store
        .get_session_by_access_hash(&hash_token(&token))
        .await?
        .ok_or_else(ApiError::unauthenticated)?;
    let now = Utc::now();
    if session.revoked_at.is_some() || session.access_expires_at <= now {
        return Err(ApiError::unauthenticated());
    }
    if !via_bearer && is_mutating(method) {
        let header_token = headers
            .get("x-csrf-token")
            .and_then(|v| v.to_str().ok())
            .unwrap_or_default();
        let cookie_token = cookie_value(headers, CSRF_COOKIE).unwrap_or_default();
        if header_token.is_empty()
            || !constant_time_eq(header_token, &cookie_token)
            || !constant_time_eq(&hash_token(header_token), &session.csrf_token_hash)
        {
            return Err(ApiError::csrf());
        }
    }
    let account = state
        .store
        .get_account_by_id(session.account_id)
        .await?
        .ok_or_else(ApiError::unauthenticated)?;
    if account.status != "active" {
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "account_disabled",
            "This account has been disabled.",
        ));
    }
    Ok(AuthContext {
        account,
        session,
        via_bearer,
    })
}

pub fn require_verified(account: &Account) -> ApiResult<()> {
    if account.email_verified {
        Ok(())
    } else {
        Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "email_not_verified",
            "Verify your email address before using this feature.",
        ))
    }
}

pub struct SessionTokens {
    pub access_token: String,
    pub refresh_token: String,
    pub csrf_token: String,
    pub session: Session,
}

pub async fn create_session(
    state: &AppState,
    account_id: Uuid,
    family_id: Option<Uuid>,
) -> ApiResult<SessionTokens> {
    let now = Utc::now();
    let access_token = random_token();
    let refresh_token = random_token();
    let csrf_token = random_token();
    let session = Session {
        id: Uuid::new_v4(),
        account_id,
        family_id: family_id.unwrap_or_else(Uuid::new_v4),
        access_token_hash: hash_token(&access_token),
        refresh_token_hash: hash_token(&refresh_token),
        csrf_token_hash: hash_token(&csrf_token),
        access_expires_at: now + Duration::seconds(state.config.access_ttl_secs),
        refresh_expires_at: now + Duration::seconds(state.config.refresh_ttl_secs),
        revoked_at: None,
        refresh_used_at: None,
        created_at: now,
        last_seen_at: now,
    };
    let session = state.store.create_session(session).await?;
    Ok(SessionTokens {
        access_token,
        refresh_token,
        csrf_token,
        session,
    })
}

pub fn session_cookies(state: &AppState, tokens: &SessionTokens) -> Vec<String> {
    let secure = state.config.cookie_secure;
    vec![
        build_cookie(
            ACCESS_COOKIE,
            &tokens.access_token,
            state.config.access_ttl_secs,
            true,
            secure,
        ),
        build_cookie(
            REFRESH_COOKIE,
            &tokens.refresh_token,
            state.config.refresh_ttl_secs,
            true,
            secure,
        ),
        // Readable by the web client so it can echo it in X-CSRF-Token.
        build_cookie(
            CSRF_COOKIE,
            &tokens.csrf_token,
            state.config.refresh_ttl_secs,
            false,
            secure,
        ),
    ]
}

pub fn cleared_session_cookies(state: &AppState) -> Vec<String> {
    let secure = state.config.cookie_secure;
    vec![
        clear_cookie(ACCESS_COOKIE, true, secure),
        clear_cookie(REFRESH_COOKIE, true, secure),
        clear_cookie(CSRF_COOKIE, false, secure),
    ]
}

/// Create default settings + free subscription rows for a new account.
pub async fn ensure_account_defaults(state: &AppState, account_id: Uuid) -> ApiResult<()> {
    if state.store.get_settings(account_id).await?.is_none() {
        state
            .store
            .upsert_settings(account_id, json!({}), None)
            .await?;
    }
    if state.store.get_subscription(account_id).await?.is_none() {
        let now = Utc::now();
        state
            .store
            .upsert_subscription(Subscription {
                id: Uuid::new_v4(),
                account_id,
                plan: "free".to_string(),
                status: "active".to_string(),
                current_period_end: None,
                provider: None,
                provider_ref: None,
                cancel_at_period_end: false,
                created_at: now,
                updated_at: now,
            })
            .await?;
    }
    Ok(())
}

pub async fn plan_of(state: &AppState, account_id: Uuid) -> ApiResult<String> {
    let subscription = state.store.get_subscription(account_id).await?;
    Ok(subscription
        .map(|s| s.plan)
        .unwrap_or_else(|| "free".to_string()))
}

pub async fn settings_of(state: &AppState, account_id: Uuid) -> ApiResult<AccountSettings> {
    ensure_account_defaults(state, account_id).await?;
    state
        .store
        .get_settings(account_id)
        .await?
        .ok_or_else(ApiError::internal)
}

// ---- serializers ----------------------------------------------------------

pub fn account_json(account: &Account) -> Value {
    json!({
        "id": account.id,
        "email": account.email,
        "displayName": account.display_name,
        "locale": account.locale,
        "emailVerified": account.email_verified,
        "status": account.status,
        "createdAt": account.created_at,
        "updatedAt": account.updated_at,
    })
}

pub fn subscription_json(subscription: &Subscription) -> Value {
    json!({
        "id": subscription.id,
        "plan": subscription.plan,
        "status": subscription.status,
        "currentPeriodEnd": subscription.current_period_end,
        "provider": subscription.provider,
        "cancelAtPeriodEnd": subscription.cancel_at_period_end,
        "createdAt": subscription.created_at,
        "updatedAt": subscription.updated_at,
    })
}

pub fn free_subscription_json(account_id: Uuid) -> Value {
    json!({
        "id": Value::Null,
        "accountId": account_id,
        "plan": "free",
        "status": "active",
        "currentPeriodEnd": Value::Null,
        "provider": Value::Null,
        "cancelAtPeriodEnd": false,
    })
}
