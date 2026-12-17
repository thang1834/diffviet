//! Identity module: registration, sessions, email verification, password
//! reset, OAuth Google/GitHub (#43: state + PKCE, verified-email policy),
//! profile, settings and sync metadata.

use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode};
use axum::response::Response;
use axum::routing::{get, patch, post};
use axum::Router;
use chrono::{Duration, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::config::OAuthProviderConfig;
use crate::error::{ApiError, ApiResult};
use crate::models::{Account, AuthToken, OAuthIdentity};
use crate::modules::history::{folder_json, history_metadata_json};
use crate::security::{
    build_cookie, client_ip, constant_time_eq, cookie_value, hash_password, hash_token,
    pkce_challenge, random_token, random_token_bytes, validate_email, validate_optional_text,
    validate_password, verify_against_dummy, verify_password, CSRF_COOKIE, OAUTH_PKCE_COOKIE,
    OAUTH_STATE_COOKIE, REFRESH_COOKIE,
};
use crate::{
    account_json, authenticate, cleared_session_cookies, create_session, ensure_account_defaults,
    json_response, parse_optional_json, plan_of, session_cookies, settings_of, subscription_json,
    AppJson, AppState, SessionTokens,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/auth/register", post(register))
        .route("/api/v1/auth/login", post(login))
        .route("/api/v1/auth/logout", post(logout))
        .route("/api/v1/auth/refresh", post(refresh))
        .route(
            "/api/v1/auth/verify-email",
            post(verify_email).get(verify_email_link),
        )
        .route(
            "/api/v1/auth/verify-email/resend",
            post(resend_verification),
        )
        .route("/api/v1/auth/password-reset", post(password_reset))
        .route(
            "/api/v1/auth/password-reset/confirm",
            post(password_reset_confirm),
        )
        .route("/api/v1/auth/oauth/providers", get(oauth_providers))
        .route("/api/v1/auth/oauth/{provider}/start", get(oauth_start))
        .route("/api/v1/auth/oauth/callback", get(oauth_callback))
        .route("/api/v1/profile", get(get_profile).patch(patch_profile))
        .route("/api/v1/profile/settings", patch(patch_settings))
        .route("/api/v1/sync", get(sync))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RegisterRequest {
    email: String,
    password: String,
    display_name: Option<String>,
    locale: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LoginRequest {
    email: String,
    password: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TokenRequest {
    token: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct EmailRequest {
    email: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PasswordResetRequest {
    email: Option<String>,
    token: Option<String>,
    new_password: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RefreshRequest {
    refresh_token: Option<String>,
}

fn auth_rate_limit(state: &AppState, headers: &HeaderMap, subject: &str) -> ApiResult<()> {
    state.limiter.check(
        &format!("auth:{}:{subject}", client_ip(headers)),
        state.config.auth_rate_limit,
        state.config.auth_rate_window_secs,
    )
}

async fn issue_auth_token(
    state: &AppState,
    account: &Account,
    kind: &str,
    ttl_hours: i64,
) -> ApiResult<String> {
    let token = random_token();
    let now = Utc::now();
    state
        .store
        .create_auth_token(AuthToken {
            id: Uuid::new_v4(),
            account_id: account.id,
            kind: kind.to_string(),
            token_hash: hash_token(&token),
            expires_at: now + Duration::hours(ttl_hours),
            used_at: None,
            created_at: now,
        })
        .await?;
    state
        .mailer
        .send_token(kind, &account.email, &token)
        .await?;
    Ok(token)
}

async fn session_response(
    state: &AppState,
    account: &Account,
    tokens: SessionTokens,
    status: StatusCode,
    extra_cookies: &[String],
) -> ApiResult<Response> {
    let plan = plan_of(state, account.id).await?;
    let mut cookies = session_cookies(state, &tokens);
    cookies.extend(extra_cookies.iter().cloned());
    Ok(json_response(
        status,
        json!({
            "account": account_json(account),
            "plan": plan,
            "accessToken": tokens.access_token,
            "csrfToken": tokens.csrf_token,
            "tokenType": "Bearer",
            "expiresIn": state.config.access_ttl_secs,
        }),
        &cookies,
    ))
}

async fn register(
    State(state): State<AppState>,
    headers: HeaderMap,
    AppJson(body): AppJson<RegisterRequest>,
) -> ApiResult<Response> {
    auth_rate_limit(&state, &headers, "register")?;
    let email = validate_email(&body.email)?;
    validate_password(&body.password)?;
    let display_name = validate_optional_text(&body.display_name, "displayName", 100)?;
    let locale = validate_locale(body.locale.as_deref())?;
    if state.store.get_account_by_email(&email).await?.is_some() {
        return Err(ApiError::conflict(
            "email_already_registered",
            "An account with this email already exists.",
        ));
    }
    let now = Utc::now();
    let account = state
        .store
        .create_account(Account {
            id: Uuid::new_v4(),
            email,
            password_hash: Some(hash_password(&body.password)?),
            display_name,
            locale,
            email_verified: false,
            status: "active".to_string(),
            created_at: now,
            updated_at: now,
        })
        .await?;
    ensure_account_defaults(&state, account.id).await?;
    let token = issue_auth_token(&state, &account, "email_verification", 24).await?;
    let mut payload = json!({
        "account": account_json(&account),
        "plan": "free",
        "emailVerified": false,
    });
    if state.config.app_env.is_development() {
        payload["devVerificationToken"] = json!(token);
    }
    Ok(json_response(StatusCode::CREATED, payload, &[]))
}

fn validate_locale(locale: Option<&str>) -> ApiResult<String> {
    match locale {
        None => Ok("vi".to_string()),
        Some(raw) => {
            let locale = raw.trim();
            if locale.len() >= 2
                && locale.len() <= 10
                && locale
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-')
            {
                Ok(locale.to_string())
            } else {
                Err(ApiError::validation(
                    "locale must be a language tag such as vi or en.",
                ))
            }
        }
    }
}

async fn login(
    State(state): State<AppState>,
    headers: HeaderMap,
    AppJson(body): AppJson<LoginRequest>,
) -> ApiResult<Response> {
    let email = body.email.trim().to_ascii_lowercase();
    auth_rate_limit(&state, &headers, &email)?;
    // Unknown email, OAuth-only account and wrong password all return the
    // same error and burn the same Argon2 work.
    let account = state.store.get_account_by_email(&email).await?;
    let Some(account) = account else {
        verify_against_dummy(&body.password);
        return Err(ApiError::invalid_credentials());
    };
    match &account.password_hash {
        Some(hash) if verify_password(&body.password, hash) => {}
        Some(_) => return Err(ApiError::invalid_credentials()),
        None => {
            verify_against_dummy(&body.password);
            return Err(ApiError::invalid_credentials());
        }
    }
    if account.status != "active" {
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "account_disabled",
            "This account has been disabled.",
        ));
    }
    ensure_account_defaults(&state, account.id).await?;
    let tokens = create_session(&state, account.id, None).await?;
    session_response(&state, &account, tokens, StatusCode::OK, &[]).await
}

async fn logout(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let mut session = auth.session;
    session.revoked_at = Some(Utc::now());
    state.store.update_session(session).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "status": "ok", "loggedOut": true }),
        &cleared_session_cookies(&state),
    ))
}

async fn refresh(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> ApiResult<Response> {
    let parsed: Option<RefreshRequest> = parse_optional_json(&body)?;
    let (refresh_token, via_cookie) = match parsed.and_then(|r| r.refresh_token) {
        Some(token) if !token.trim().is_empty() => (token, false),
        _ => match cookie_value(&headers, REFRESH_COOKIE) {
            Some(token) => (token, true),
            None => return Err(ApiError::unauthenticated()),
        },
    };
    let session = state
        .store
        .get_session_by_refresh_hash(&hash_token(&refresh_token))
        .await?
        .ok_or_else(ApiError::unauthenticated)?;
    let now = Utc::now();
    // Reuse of an already-rotated refresh token means the token family may
    // be compromised: revoke the whole family.
    if session.refresh_used_at.is_some() {
        state
            .store
            .revoke_session_family(session.family_id, now)
            .await?;
        return Err(ApiError::new(
            StatusCode::UNAUTHORIZED,
            "refresh_token_reuse_detected",
            "Refresh token reuse detected. Please sign in again.",
        ));
    }
    if session.revoked_at.is_some() || session.refresh_expires_at <= now {
        return Err(ApiError::unauthenticated());
    }
    if via_cookie {
        // Refresh is a mutating cookie-authenticated request: CSRF required.
        let header_token = headers
            .get("x-csrf-token")
            .and_then(|v| v.to_str().ok())
            .unwrap_or_default();
        let cookie_token = cookie_value(&headers, CSRF_COOKIE).unwrap_or_default();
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
    let family_id = session.family_id;
    let mut old = session;
    old.refresh_used_at = Some(now);
    old.revoked_at = Some(now);
    state.store.update_session(old).await?;
    let tokens = create_session(&state, account.id, Some(family_id)).await?;
    session_response(&state, &account, tokens, StatusCode::OK, &[]).await
}

async fn consume_verification(state: &AppState, token: &str) -> ApiResult<Account> {
    let consumed = state
        .store
        .consume_auth_token("email_verification", &hash_token(token), Utc::now())
        .await?;
    let Some(consumed) = consumed else {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "email_verification_token_invalid",
            "Verification token is invalid or has expired.",
        ));
    };
    let mut account = state
        .store
        .get_account_by_id(consumed.account_id)
        .await?
        .ok_or_else(ApiError::internal)?;
    account.email_verified = true;
    account.updated_at = Utc::now();
    state.store.update_account(account).await
}

async fn verify_email(
    State(state): State<AppState>,
    headers: HeaderMap,
    AppJson(body): AppJson<TokenRequest>,
) -> ApiResult<Response> {
    auth_rate_limit(&state, &headers, "verify-email")?;
    let account = consume_verification(&state, &body.token).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "status": "ok", "emailVerified": true, "account": account_json(&account) }),
        &[],
    ))
}

#[derive(Deserialize)]
struct TokenQuery {
    token: String,
}

async fn verify_email_link(
    State(state): State<AppState>,
    Query(query): Query<TokenQuery>,
) -> ApiResult<Response> {
    let account = consume_verification(&state, &query.token).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "status": "ok", "emailVerified": true, "account": account_json(&account) }),
        &[],
    ))
}

async fn resend_verification(
    State(state): State<AppState>,
    headers: HeaderMap,
    AppJson(body): AppJson<EmailRequest>,
) -> ApiResult<Response> {
    let email = body.email.trim().to_ascii_lowercase();
    auth_rate_limit(&state, &headers, &email)?;
    // Generic response either way: do not reveal whether the email exists.
    let mut payload = json!({ "status": "ok" });
    if let Some(account) = state.store.get_account_by_email(&email).await? {
        if !account.email_verified {
            let token = issue_auth_token(&state, &account, "email_verification", 24).await?;
            if state.config.app_env.is_development() {
                payload["devVerificationToken"] = json!(token);
            }
        }
    }
    Ok(json_response(StatusCode::OK, payload, &[]))
}

async fn password_reset(
    State(state): State<AppState>,
    headers: HeaderMap,
    AppJson(body): AppJson<PasswordResetRequest>,
) -> ApiResult<Response> {
    if body.token.is_some() || body.new_password.is_some() {
        let token = body.token.unwrap_or_default();
        let new_password = body.new_password.unwrap_or_default();
        return confirm_reset(&state, &token, &new_password).await;
    }
    let email = body
        .email
        .ok_or_else(|| ApiError::validation("email is required."))?
        .trim()
        .to_ascii_lowercase();
    auth_rate_limit(&state, &headers, &email)?;
    let mut payload = json!({ "status": "ok" });
    if let Some(account) = state.store.get_account_by_email(&email).await? {
        let token = issue_auth_token(&state, &account, "password_reset", 1).await?;
        if state.config.app_env.is_development() {
            payload["devResetToken"] = json!(token);
        }
    }
    Ok(json_response(StatusCode::OK, payload, &[]))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PasswordResetConfirmRequest {
    token: String,
    new_password: String,
}

async fn password_reset_confirm(
    State(state): State<AppState>,
    AppJson(body): AppJson<PasswordResetConfirmRequest>,
) -> ApiResult<Response> {
    confirm_reset(&state, &body.token, &body.new_password).await
}

async fn confirm_reset(state: &AppState, token: &str, new_password: &str) -> ApiResult<Response> {
    validate_password(new_password)?;
    let consumed = state
        .store
        .consume_auth_token("password_reset", &hash_token(token), Utc::now())
        .await?;
    let Some(consumed) = consumed else {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "password_reset_token_invalid",
            "Password reset token is invalid or has expired.",
        ));
    };
    let mut account = state
        .store
        .get_account_by_id(consumed.account_id)
        .await?
        .ok_or_else(ApiError::internal)?;
    account.password_hash = Some(hash_password(new_password)?);
    // A completed reset proves mailbox ownership.
    account.email_verified = true;
    account.updated_at = Utc::now();
    state.store.update_account(account).await?;
    // Every existing session is revoked after a password reset.
    state
        .store
        .revoke_all_sessions(consumed.account_id, Utc::now())
        .await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "status": "ok", "passwordReset": true }),
        &cleared_session_cookies(state),
    ))
}

// ---- profile / settings / sync -------------------------------------------

async fn get_profile(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    ensure_account_defaults(&state, auth.account.id).await?;
    let settings = settings_of(&state, auth.account.id).await?;
    let subscription = state.store.get_subscription(auth.account.id).await?;
    let (plan, subscription_json) = match &subscription {
        Some(sub) => (sub.plan.clone(), subscription_json(sub)),
        None => (
            "free".to_string(),
            crate::free_subscription_json(auth.account.id),
        ),
    };
    Ok(json_response(
        StatusCode::OK,
        json!({
            "account": account_json(&auth.account),
            "plan": plan,
            "subscription": subscription_json,
            "settings": settings.settings,
            "settingsVersion": settings.version,
        }),
        &[],
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PatchProfileRequest {
    display_name: Option<String>,
    locale: Option<String>,
}

async fn patch_profile(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    AppJson(body): AppJson<PatchProfileRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let mut account = auth.account;
    if body.display_name.is_some() {
        account.display_name = validate_optional_text(&body.display_name, "displayName", 100)?;
    }
    if body.locale.is_some() {
        account.locale = validate_locale(body.locale.as_deref())?;
    }
    account.updated_at = Utc::now();
    let account = state.store.update_account(account).await?;
    let plan = plan_of(&state, account.id).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "account": account_json(&account), "plan": plan }),
        &[],
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PatchSettingsRequest {
    settings: Value,
    version: i64,
}

async fn patch_settings(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    AppJson(body): AppJson<PatchSettingsRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    if !body.settings.is_object() {
        return Err(ApiError::validation("settings must be a JSON object."));
    }
    if body.settings.to_string().len() > 64 * 1024 {
        return Err(ApiError::payload_too_large("settings object is too large."));
    }
    ensure_account_defaults(&state, auth.account.id).await?;
    let updated = state
        .store
        .upsert_settings(auth.account.id, body.settings, Some(body.version))
        .await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "settings": updated.settings, "settingsVersion": updated.version }),
        &[],
    ))
}

async fn sync(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let settings = settings_of(&state, auth.account.id).await?;
    let history = state.store.list_history(auth.account.id).await?;
    let folders = state.store.list_folders(auth.account.id).await?;
    let plan = plan_of(&state, auth.account.id).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({
            "account": account_json(&auth.account),
            "plan": plan,
            "settings": settings.settings,
            "settingsVersion": settings.version,
            "history": history.iter().map(history_metadata_json).collect::<Vec<_>>(),
            "folders": folders.iter().map(folder_json).collect::<Vec<_>>(),
            "serverTime": Utc::now(),
        }),
        &[],
    ))
}

// ---- OAuth (#43: Google/GitHub) -------------------------------------------
//
// Authorization-code flow with state (CSRF, bound to the provider) + PKCE
// S256. The verifier never leaves the HttpOnly cookie + token request.
// Email policy: only a provider-verified email may create an account or
// link to an existing password account (account-takeover guard). An
// already-linked identity (provider+subject) signs in regardless of the
// email claim. Providers are off (503) until client id/secret/redirect
// are configured; nothing here logs codes, tokens or secrets.

fn oauth_config<'a>(state: &'a AppState, provider: &str) -> ApiResult<&'a OAuthProviderConfig> {
    match provider {
        "google" => Ok(&state.config.oauth_google),
        "github" => Ok(&state.config.oauth_github),
        _ => Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "oauth_provider_not_supported",
            "OAuth provider must be google or github.",
        )),
    }
}

/// Public discovery for the web UI: which login buttons to render.
async fn oauth_providers(State(state): State<AppState>) -> Response {
    let entry = |provider: &str, config: &OAuthProviderConfig| {
        json!({
            "provider": provider,
            "configured": config.is_configured(),
            "startPath": format!("/api/v1/auth/oauth/{provider}/start"),
        })
    };
    json_response(
        StatusCode::OK,
        json!({
            "providers": [
                entry("google", &state.config.oauth_google),
                entry("github", &state.config.oauth_github),
            ]
        }),
        &[],
    )
}

fn percent_encode(raw: &str) -> String {
    let mut out = String::new();
    for byte in raw.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char)
            }
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

async fn oauth_start(
    State(state): State<AppState>,
    Path(provider): Path<String>,
) -> ApiResult<Response> {
    let config = oauth_config(&state, &provider)?;
    if !config.is_configured() {
        return Err(ApiError::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "oauth_not_configured",
            "OAuth login is not configured for this provider.",
        ));
    }
    let oauth_state = random_token();
    let verifier = random_token_bytes(48);
    let scope = if provider == "google" {
        "openid email profile"
    } else {
        "read:user user:email"
    };
    let location = format!(
        "{}?client_id={}&redirect_uri={}&response_type=code&scope={}&state={}\
         &code_challenge={}&code_challenge_method=S256",
        config.authorize_url,
        percent_encode(config.client_id.as_deref().unwrap_or_default()),
        percent_encode(config.redirect_uri.as_deref().unwrap_or_default()),
        percent_encode(scope),
        percent_encode(&oauth_state),
        percent_encode(&pkce_challenge(&verifier)),
    );
    let secure = state.config.cookie_secure;
    let cookies = [
        build_cookie(
            OAUTH_STATE_COOKIE,
            &format!("{provider}.{oauth_state}"),
            600,
            true,
            secure,
        ),
        build_cookie(OAUTH_PKCE_COOKIE, &verifier, 600, true, secure),
    ];
    let mut response = json_response(StatusCode::FOUND, json!({ "status": "redirect" }), &cookies);
    if let Ok(value) = location.parse::<HeaderValue>() {
        response
            .headers_mut()
            .insert(axum::http::header::LOCATION, value);
    }
    Ok(response)
}

#[derive(Deserialize)]
struct OAuthCallbackQuery {
    provider: Option<String>,
    code: Option<String>,
    state: Option<String>,
    error: Option<String>,
}

fn oauth_failed() -> ApiError {
    ApiError::new(
        StatusCode::UNAUTHORIZED,
        "oauth_failed",
        "OAuth login failed or was cancelled.",
    )
}

async fn oauth_callback(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<OAuthCallbackQuery>,
) -> ApiResult<Response> {
    let provider = query.provider.unwrap_or_default();
    let config = oauth_config(&state, &provider)?.clone();
    if !config.is_configured() {
        return Err(ApiError::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "oauth_not_configured",
            "OAuth login is not configured for this provider.",
        ));
    }
    if query.error.is_some() {
        return Err(oauth_failed());
    }
    let code = query
        .code
        .filter(|c| !c.is_empty() && c.len() <= 2048)
        .ok_or_else(oauth_failed)?;
    let presented_state = query.state.unwrap_or_default();
    let expected_cookie = format!("{provider}.{presented_state}");
    let cookie_state = cookie_value(&headers, OAUTH_STATE_COOKIE).unwrap_or_default();
    let verifier = cookie_value(&headers, OAUTH_PKCE_COOKIE).unwrap_or_default();
    if presented_state.is_empty()
        || !constant_time_eq(&expected_cookie, &cookie_state)
        || verifier.is_empty()
    {
        return Err(oauth_failed());
    }
    let profile = exchange_oauth_code(&provider, &config, &code, &verifier).await?;
    let account = upsert_oauth_account(&state, &provider, &profile).await?;
    if account.status != "active" {
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "account_disabled",
            "This account has been disabled.",
        ));
    }
    ensure_account_defaults(&state, account.id).await?;
    let tokens = create_session(&state, account.id, None).await?;
    let secure = state.config.cookie_secure;
    let clear = [
        build_cookie(OAUTH_STATE_COOKIE, "", 0, true, secure),
        build_cookie(OAUTH_PKCE_COOKIE, "", 0, true, secure),
    ];
    if let Some(redirect) = &state.config.oauth_success_redirect {
        let mut cookies = session_cookies(&state, &tokens);
        cookies.extend(clear);
        let mut response =
            json_response(StatusCode::FOUND, json!({ "status": "redirect" }), &cookies);
        if let Ok(value) = redirect.parse::<HeaderValue>() {
            response
                .headers_mut()
                .insert(axum::http::header::LOCATION, value);
        }
        return Ok(response);
    }
    session_response(&state, &account, tokens, StatusCode::OK, &clear).await
}

pub(crate) struct OAuthProfile {
    pub(crate) subject: String,
    pub(crate) email: String,
    pub(crate) email_verified: bool,
    pub(crate) display_name: Option<String>,
}

fn claim_bool(value: Option<&Value>) -> bool {
    match value {
        Some(Value::Bool(b)) => *b,
        Some(Value::String(s)) => s == "true",
        _ => false,
    }
}

async fn exchange_oauth_code(
    provider: &str,
    config: &OAuthProviderConfig,
    code: &str,
    verifier: &str,
) -> ApiResult<OAuthProfile> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|_| oauth_failed())?;
    let token_response = client
        .post(&config.token_url)
        .header(reqwest::header::ACCEPT, "application/json")
        .form(&[
            ("client_id", config.client_id.as_deref().unwrap_or_default()),
            (
                "client_secret",
                config.client_secret.as_deref().unwrap_or_default(),
            ),
            ("code", code),
            ("code_verifier", verifier),
            (
                "redirect_uri",
                config.redirect_uri.as_deref().unwrap_or_default(),
            ),
            ("grant_type", "authorization_code"),
        ])
        .send()
        .await
        .map_err(|_| oauth_failed())?;
    if !token_response.status().is_success() {
        tracing::warn!(
            provider,
            status = token_response.status().as_u16(),
            "oauth token exchange failed"
        );
        return Err(oauth_failed());
    }
    let token_json: Value = token_response.json().await.map_err(|_| oauth_failed())?;
    let access_token = token_json
        .get("access_token")
        .and_then(|v| v.as_str())
        .filter(|t| !t.is_empty() && t.len() <= 4096)
        .ok_or_else(oauth_failed)?;
    let userinfo = client
        .get(&config.userinfo_url)
        .bearer_auth(access_token)
        .header(reqwest::header::ACCEPT, "application/json")
        .header(reqwest::header::USER_AGENT, "diffviet-server")
        .send()
        .await
        .map_err(|_| oauth_failed())?;
    if !userinfo.status().is_success() {
        return Err(oauth_failed());
    }
    let profile: Value = userinfo.json().await.map_err(|_| oauth_failed())?;
    let subject = profile
        .get("sub")
        .and_then(|v| v.as_str().map(|s| s.to_string()))
        .or_else(|| match profile.get("id") {
            Some(Value::Number(n)) => Some(n.to_string()),
            Some(Value::String(s)) => Some(s.clone()),
            _ => None,
        })
        .filter(|s| !s.is_empty() && s.len() <= 255)
        .ok_or_else(oauth_failed)?;
    let mut email = profile
        .get("email")
        .and_then(|v| v.as_str())
        .map(|s| s.to_ascii_lowercase());
    // Google userinfo carries email_verified; GitHub /user does not, so
    // GitHub verification always comes from /user/emails (primary first).
    let mut email_verified = claim_bool(profile.get("email_verified"));
    if provider == "github" {
        email_verified = false;
        if let Some(base) = config.userinfo_url.strip_suffix("/user") {
            if let Ok(response) = client
                .get(format!("{base}/user/emails"))
                .bearer_auth(access_token)
                .header(reqwest::header::ACCEPT, "application/json")
                .header(reqwest::header::USER_AGENT, "diffviet-server")
                .send()
                .await
            {
                if let Ok(emails) = response.json::<Value>().await {
                    if let Some(list) = emails.as_array() {
                        let chosen = list
                            .iter()
                            .find(|e| {
                                e.get("primary").and_then(|v| v.as_bool()) == Some(true)
                                    && e.get("verified").and_then(|v| v.as_bool()) == Some(true)
                            })
                            .or_else(|| {
                                list.iter().find(|e| {
                                    e.get("verified").and_then(|v| v.as_bool()) == Some(true)
                                })
                            })
                            .or_else(|| {
                                list.iter().find(|e| {
                                    e.get("primary").and_then(|v| v.as_bool()) == Some(true)
                                })
                            });
                        if let Some(entry) = chosen {
                            email = entry
                                .get("email")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_ascii_lowercase());
                            email_verified =
                                entry.get("verified").and_then(|v| v.as_bool()) == Some(true);
                        }
                    }
                }
            }
        }
    }
    let email = email.ok_or_else(oauth_failed)?;
    let display_name = profile
        .get("name")
        .and_then(|v| v.as_str())
        .or_else(|| profile.get("login").and_then(|v| v.as_str()))
        .map(|s| s.chars().take(120).collect());
    Ok(OAuthProfile {
        subject,
        email,
        email_verified,
        display_name,
    })
}

pub(crate) async fn upsert_oauth_account(
    state: &AppState,
    provider: &str,
    profile: &OAuthProfile,
) -> ApiResult<Account> {
    if let Some(identity) = state
        .store
        .get_oauth_identity(provider, &profile.subject)
        .await?
    {
        return state
            .store
            .get_account_by_id(identity.account_id)
            .await?
            .ok_or_else(ApiError::internal);
    }
    // New link/creation requires a provider-verified email; an unverified
    // claim must never attach to (or create) an account by email alone.
    if !profile.email_verified {
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "oauth_email_not_verified",
            "The provider email is not verified; verify it with the provider first.",
        ));
    }
    let email = validate_email(&profile.email).map_err(|_| oauth_failed())?;
    let account = match state.store.get_account_by_email(&email).await? {
        Some(mut existing) => {
            if !existing.email_verified {
                existing.email_verified = true;
                existing.updated_at = Utc::now();
                existing = state.store.update_account(existing).await?;
            }
            existing
        }
        None => {
            let now = Utc::now();
            state
                .store
                .create_account(Account {
                    id: Uuid::new_v4(),
                    email: email.clone(),
                    password_hash: None,
                    display_name: profile.display_name.clone(),
                    locale: "vi".to_string(),
                    email_verified: true,
                    status: "active".to_string(),
                    created_at: now,
                    updated_at: now,
                })
                .await?
        }
    };
    state
        .store
        .create_oauth_identity(OAuthIdentity {
            id: Uuid::new_v4(),
            account_id: account.id,
            provider: provider.to_string(),
            provider_subject: profile.subject.clone(),
            email: Some(email),
            created_at: Utc::now(),
        })
        .await?;
    Ok(account)
}
