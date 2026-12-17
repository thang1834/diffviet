//! Password hashing (Argon2id), opaque tokens, cookies, validation and the
//! in-memory rate limiter. Plain tokens/passwords are never stored or logged.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use argon2::password_hash::{PasswordHasher, PasswordVerifier};
use argon2::{Argon2, PasswordHash};
use axum::http::{HeaderMap, Method};
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use base64::Engine;
use sha2::{Digest, Sha256};

use crate::error::{ApiError, ApiResult};

pub const ACCESS_COOKIE: &str = "dv_access";
pub const REFRESH_COOKIE: &str = "dv_refresh";
pub const CSRF_COOKIE: &str = "dv_csrf";
pub const OAUTH_STATE_COOKIE: &str = "dv_oauth_state";
pub const OAUTH_PKCE_COOKIE: &str = "dv_oauth_pkce";

pub fn hash_password(password: &str) -> ApiResult<String> {
    Argon2::default()
        .hash_password(password.as_bytes())
        .map(|hash| hash.to_string())
        .map_err(|_| ApiError::internal())
}

pub fn verify_password(password: &str, stored_hash: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(stored_hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok()
}

/// Burn the same Argon2 work for unknown accounts so login timing does not
/// reveal whether an email exists.
pub fn verify_against_dummy(password: &str) {
    use std::sync::OnceLock;
    static DUMMY: OnceLock<String> = OnceLock::new();
    let dummy = DUMMY.get_or_init(|| {
        hash_password("dummy-password-for-timing-equalization").unwrap_or_default()
    });
    let _ = verify_password(password, dummy);
}

/// 256-bit opaque token, base64url without padding.
pub fn random_token() -> String {
    random_token_bytes(32)
}

pub fn random_token_bytes(len: usize) -> String {
    let mut bytes = vec![0u8; len];
    rand::fill(&mut bytes[..]);
    URL_SAFE_NO_PAD.encode(bytes)
}

/// Share ids carry 256 bits of entropy (>= the 128-bit requirement).
pub fn random_share_id() -> String {
    random_token_bytes(32)
}

pub fn hash_token(token: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(token.as_bytes());
    hex_encode(&hasher.finalize())
}

/// HMAC-SHA256 hex digest (webhook signatures: Stripe/Paddle/VietQR and
/// outbound DiffViet webhooks). Verified against RFC 4231 in phase4 tests.
pub fn hmac_sha256_hex(key: &[u8], message: &[u8]) -> String {
    let mut key_block = [0u8; 64];
    if key.len() > 64 {
        let digest = Sha256::digest(key);
        key_block[..32].copy_from_slice(&digest);
    } else {
        key_block[..key.len()].copy_from_slice(key);
    }
    let ipad: Vec<u8> = key_block.iter().map(|b| b ^ 0x36).collect();
    let opad: Vec<u8> = key_block.iter().map(|b| b ^ 0x5c).collect();
    let mut inner = Sha256::new();
    inner.update(&ipad);
    inner.update(message);
    let inner_hash = inner.finalize();
    let mut outer = Sha256::new();
    outer.update(&opad);
    outer.update(inner_hash);
    hex_encode(&outer.finalize())
}

/// PKCE S256 code challenge for an OAuth code verifier (RFC 7636).
pub fn pkce_challenge(verifier: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(verifier.as_bytes());
    URL_SAFE_NO_PAD.encode(hasher.finalize())
}

pub fn hex_encode(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Constant-time equality for token/state comparison.
pub fn constant_time_eq(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for i in 0..a.len() {
        diff |= a[i] ^ b[i];
    }
    diff == 0
}

pub fn cookie_value(headers: &HeaderMap, name: &str) -> Option<String> {
    let raw = headers.get(axum::http::header::COOKIE)?.to_str().ok()?;
    for part in raw.split(';') {
        let part = part.trim();
        if let Some((key, value)) = part.split_once('=') {
            if key.trim() == name {
                return Some(value.trim().to_string());
            }
        }
    }
    None
}

pub fn build_cookie(
    name: &str,
    value: &str,
    max_age_secs: i64,
    http_only: bool,
    secure: bool,
) -> String {
    let mut cookie = format!("{name}={value}; Path=/; Max-Age={max_age_secs}; SameSite=Lax");
    if http_only {
        cookie.push_str("; HttpOnly");
    }
    if secure {
        cookie.push_str("; Secure");
    }
    cookie
}

pub fn clear_cookie(name: &str, http_only: bool, secure: bool) -> String {
    build_cookie(name, "", 0, http_only, secure)
}

pub fn bearer_token(headers: &HeaderMap) -> Option<String> {
    let raw = headers
        .get(axum::http::header::AUTHORIZATION)?
        .to_str()
        .ok()?;
    raw.strip_prefix("Bearer ")
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
}

pub fn is_mutating(method: &Method) -> bool {
    matches!(
        *method,
        Method::POST | Method::PATCH | Method::PUT | Method::DELETE
    )
}

/// Best-effort client IP for rate limiting. Behind a trusted reverse proxy
/// the first X-Forwarded-For hop is used; direct deployments should strip
/// that header at the edge (documented in the server README).
pub fn client_ip(headers: &HeaderMap) -> String {
    if let Some(forwarded) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
        if let Some(first) = forwarded.split(',').next() {
            let first = first.trim();
            if !first.is_empty() {
                return first.to_string();
            }
        }
    }
    "unknown".to_string()
}

// ---- validation helpers -------------------------------------------------

pub fn validate_email(raw: &str) -> ApiResult<String> {
    let email = raw.trim().to_ascii_lowercase();
    let valid = email.len() <= 254
        && email.matches('@').count() == 1
        && email
            .split_once('@')
            .map(|(local, domain)| {
                !local.is_empty()
                    && local.len() <= 64
                    && !local.starts_with('.')
                    && !local.ends_with('.')
                    && domain.contains('.')
                    && !domain.starts_with('.')
                    && !domain.ends_with('.')
                    && domain.split('.').all(|label| {
                        !label.is_empty()
                            && label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
                    })
                    && email.chars().all(|c| !c.is_whitespace() && !c.is_control())
            })
            .unwrap_or(false);
    if valid {
        Ok(email)
    } else {
        Err(ApiError::validation("A valid email address is required."))
    }
}

pub fn validate_password(password: &str) -> ApiResult<()> {
    let len = password.chars().count();
    if !(10..=128).contains(&len) {
        return Err(ApiError::validation(
            "Password must be between 10 and 128 characters.",
        ));
    }
    Ok(())
}

pub fn validate_optional_text(
    value: &Option<String>,
    field: &str,
    max_len: usize,
) -> ApiResult<Option<String>> {
    match value {
        None => Ok(None),
        Some(text) => {
            let trimmed = text.trim().to_string();
            if trimmed.chars().count() > max_len {
                return Err(ApiError::validation(format!(
                    "{field} must be at most {max_len} characters."
                )));
            }
            Ok(if trimmed.is_empty() {
                None
            } else {
                Some(trimmed)
            })
        }
    }
}

/// Decode a client blob. Accepts standard base64 and base64url (no padding).
pub fn decode_base64_blob(raw: &str, field: &str) -> ApiResult<Vec<u8>> {
    let raw = raw.trim();
    if raw.is_empty() {
        return Err(ApiError::validation(format!("{field} must not be empty.")));
    }
    STANDARD
        .decode(raw)
        .or_else(|_| URL_SAFE_NO_PAD.decode(raw.trim_end_matches('=')))
        .map_err(|_| ApiError::validation(format!("{field} must be valid base64.")))
}

pub fn encode_base64(bytes: &[u8]) -> String {
    STANDARD.encode(bytes)
}

// ---- rate limiter --------------------------------------------------------

/// Fixed-window in-memory limiter. Single-process by design (modular
/// monolith); move to a shared store only when horizontal scaling is real.
pub struct RateLimiter {
    buckets: Mutex<HashMap<String, Vec<Instant>>>,
}

impl RateLimiter {
    pub fn new() -> Self {
        RateLimiter {
            buckets: Mutex::new(HashMap::new()),
        }
    }

    pub fn check(&self, key: &str, limit: usize, window_secs: u64) -> ApiResult<()> {
        if limit == 0 {
            return Ok(());
        }
        let now = Instant::now();
        let window = Duration::from_secs(window_secs.max(1));
        let mut buckets = self.buckets.lock().unwrap_or_else(|e| e.into_inner());
        let entry = buckets.entry(key.to_string()).or_default();
        entry.retain(|at| now.duration_since(*at) < window);
        if entry.len() >= limit {
            let oldest = entry.first().copied().unwrap_or(now);
            let retry = window
                .checked_sub(now.duration_since(oldest))
                .map(|d| d.as_secs() + 1)
                .unwrap_or(1);
            return Err(ApiError::rate_limited(retry));
        }
        entry.push(now);
        // Opportunistic cleanup so the map cannot grow without bound.
        if buckets.len() > 10_000 {
            buckets.retain(|_, hits| hits.iter().any(|at| now.duration_since(*at) < window));
        }
        Ok(())
    }
}

impl Default for RateLimiter {
    fn default() -> Self {
        Self::new()
    }
}
