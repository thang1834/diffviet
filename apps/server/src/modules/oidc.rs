//! OIDC id_token verification (#61): RS256 signature against the provider
//! JWKS plus iss/aud/exp/nonce claim checks.
//!
//! The verifier is transport-agnostic: callers inject the JWKS document
//! (fetched through the SSRF-guarded outbound path in `phase4`) so tests can
//! supply a locally generated key set without any network. Keys are cached
//! per `kid` in-process; a cache miss or an expired entry triggers one
//! refetch by the caller (see `phase4::oidc_callback`).
//!
//! Only RS256 is accepted. `alg=none`, HS256 (which would let anyone forge a
//! token with the public key as HMAC secret) and every other algorithm are
//! rejected before any key lookup.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rsa::pkcs1v15::Pkcs1v15Sign;
use rsa::{BigUint, RsaPublicKey};
use serde_json::Value;
use sha2::{Digest, Sha256};

/// DER DigestInfo prefix for SHA-256 (RFC 8017 §9.2 note 1); the hash itself
/// is appended after this prefix inside the PKCS#1 v1.5 block.
const SHA256_DIGEST_INFO_PREFIX: &[u8] = &[
    0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01, 0x05,
    0x00, 0x04, 0x20,
];

/// Clock skew tolerated on `exp`/`iat`/`nbf`, in seconds.
const CLOCK_SKEW_SECS: i64 = 60;
/// Minimum RSA modulus size accepted from a JWKS (bits).
const MIN_RSA_BITS: usize = 2048;
/// How long a fetched JWKS stays in the in-process cache.
pub const JWKS_CACHE_TTL: Duration = Duration::from_secs(3600);

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OidcVerifyError {
    MalformedToken,
    UnsupportedAlgorithm,
    UnknownKey,
    InvalidKey,
    BadSignature,
    IssuerMismatch,
    AudienceMismatch,
    Expired,
    NotYetValid,
    NonceMismatch,
    MissingSubject,
}

impl std::fmt::Display for OidcVerifyError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let msg = match self {
            Self::MalformedToken => "id_token is not a well-formed JWT",
            Self::UnsupportedAlgorithm => "id_token alg is not RS256",
            Self::UnknownKey => "no JWKS key matches the id_token kid",
            Self::InvalidKey => "JWKS key is not a usable RSA key",
            Self::BadSignature => "id_token signature verification failed",
            Self::IssuerMismatch => "id_token iss does not match the configured issuer",
            Self::AudienceMismatch => "id_token aud does not contain the client_id",
            Self::Expired => "id_token is expired",
            Self::NotYetValid => "id_token is not yet valid",
            Self::NonceMismatch => "id_token nonce does not match the login request",
            Self::MissingSubject => "id_token has no sub claim",
        };
        f.write_str(msg)
    }
}

impl std::error::Error for OidcVerifyError {}

/// Claims the caller needs after a successful verification.
#[derive(Debug, Clone)]
pub struct VerifiedIdToken {
    pub subject: String,
    pub email: Option<String>,
    pub email_verified: bool,
    pub display_name: Option<String>,
    pub claims: Value,
}

fn b64url_decode(segment: &str) -> Result<Vec<u8>, OidcVerifyError> {
    URL_SAFE_NO_PAD
        .decode(segment)
        .map_err(|_| OidcVerifyError::MalformedToken)
}

/// Parse the JOSE header and return its `kid`, enforcing `alg == RS256`.
pub fn token_kid(id_token: &str) -> Result<Option<String>, OidcVerifyError> {
    let header_segment = id_token
        .split('.')
        .next()
        .ok_or(OidcVerifyError::MalformedToken)?;
    let header: Value = serde_json::from_slice(&b64url_decode(header_segment)?)
        .map_err(|_| OidcVerifyError::MalformedToken)?;
    if header.get("alg").and_then(Value::as_str) != Some("RS256") {
        return Err(OidcVerifyError::UnsupportedAlgorithm);
    }
    Ok(header
        .get("kid")
        .and_then(Value::as_str)
        .map(|kid| kid.to_string()))
}

/// Build an RSA public key from one JWK (`kty=RSA`, base64url `n`/`e`).
fn rsa_key_from_jwk(jwk: &Value) -> Result<RsaPublicKey, OidcVerifyError> {
    if jwk.get("kty").and_then(Value::as_str) != Some("RSA") {
        return Err(OidcVerifyError::InvalidKey);
    }
    // When the provider states a use/alg, it must be signing/RS256.
    if let Some(use_) = jwk.get("use").and_then(Value::as_str) {
        if use_ != "sig" {
            return Err(OidcVerifyError::InvalidKey);
        }
    }
    if let Some(alg) = jwk.get("alg").and_then(Value::as_str) {
        if alg != "RS256" {
            return Err(OidcVerifyError::InvalidKey);
        }
    }
    let n_bytes = jwk
        .get("n")
        .and_then(Value::as_str)
        .ok_or(OidcVerifyError::InvalidKey)
        .and_then(|n| b64url_decode(n).map_err(|_| OidcVerifyError::InvalidKey))?;
    let e_bytes = jwk
        .get("e")
        .and_then(Value::as_str)
        .ok_or(OidcVerifyError::InvalidKey)
        .and_then(|e| b64url_decode(e).map_err(|_| OidcVerifyError::InvalidKey))?;
    let n = BigUint::from_bytes_be(&n_bytes);
    let e = BigUint::from_bytes_be(&e_bytes);
    if n.bits() < MIN_RSA_BITS {
        return Err(OidcVerifyError::InvalidKey);
    }
    RsaPublicKey::new(n, e).map_err(|_| OidcVerifyError::InvalidKey)
}

/// Select the verification key for `kid` from a JWKS document. A token
/// without `kid` is accepted only when the JWKS holds exactly one RSA key.
pub fn key_from_jwks(jwks: &Value, kid: Option<&str>) -> Result<RsaPublicKey, OidcVerifyError> {
    let keys = jwks
        .get("keys")
        .and_then(Value::as_array)
        .ok_or(OidcVerifyError::UnknownKey)?;
    let mut rsa_keys: Vec<&Value> = keys
        .iter()
        .filter(|k| k.get("kty").and_then(Value::as_str) == Some("RSA"))
        .collect();
    let chosen = match kid {
        Some(kid) => rsa_keys
            .into_iter()
            .find(|k| k.get("kid").and_then(Value::as_str) == Some(kid))
            .ok_or(OidcVerifyError::UnknownKey)?,
        None => {
            if rsa_keys.len() == 1 {
                rsa_keys.remove(0)
            } else {
                return Err(OidcVerifyError::UnknownKey);
            }
        }
    };
    rsa_key_from_jwk(chosen)
}

/// Expected claim values for one login attempt.
pub struct ExpectedClaims<'a> {
    pub issuer: &'a str,
    pub audience: &'a str,
    /// SHA-256 hash (hex) of the nonce sent in the authorize request, as
    /// stored server-side; the raw nonce never leaves the authorize redirect.
    pub nonce_hash: &'a str,
    /// Current time, seconds since the Unix epoch (injectable for tests).
    pub now_unix: i64,
}

/// Verify signature and claims of `id_token` against an injected JWKS
/// document. Returns the verified claims only when every check passes.
pub fn verify_id_token(
    id_token: &str,
    jwks: &Value,
    expected: &ExpectedClaims<'_>,
) -> Result<VerifiedIdToken, OidcVerifyError> {
    let kid = token_kid(id_token)?;
    let key = key_from_jwks(jwks, kid.as_deref())?;
    verify_id_token_with_key(id_token, &key, expected)
}

/// Same as [`verify_id_token`] with an already-resolved (e.g. cached) key.
pub fn verify_id_token_with_key(
    id_token: &str,
    key: &RsaPublicKey,
    expected: &ExpectedClaims<'_>,
) -> Result<VerifiedIdToken, OidcVerifyError> {
    let mut parts = id_token.split('.');
    let (header_segment, payload_segment, signature_segment) =
        match (parts.next(), parts.next(), parts.next(), parts.next()) {
            (Some(h), Some(p), Some(s), None) => (h, p, s),
            _ => return Err(OidcVerifyError::MalformedToken),
        };
    // Re-check alg here too: this entry point must not trust a prior call.
    let header: Value = serde_json::from_slice(&b64url_decode(header_segment)?)
        .map_err(|_| OidcVerifyError::MalformedToken)?;
    if header.get("alg").and_then(Value::as_str) != Some("RS256") {
        return Err(OidcVerifyError::UnsupportedAlgorithm);
    }
    let signature = b64url_decode(signature_segment)?;
    let signing_input = format!("{header_segment}.{payload_segment}");
    let digest = Sha256::digest(signing_input.as_bytes());
    let scheme = Pkcs1v15Sign {
        hash_len: Some(digest.len()),
        prefix: SHA256_DIGEST_INFO_PREFIX.into(),
    };
    key.verify(scheme, &digest, &signature)
        .map_err(|_| OidcVerifyError::BadSignature)?;

    let claims: Value = serde_json::from_slice(&b64url_decode(payload_segment)?)
        .map_err(|_| OidcVerifyError::MalformedToken)?;

    let issuer = claims
        .get("iss")
        .and_then(Value::as_str)
        .unwrap_or_default();
    if issuer.trim_end_matches('/') != expected.issuer.trim_end_matches('/') {
        return Err(OidcVerifyError::IssuerMismatch);
    }
    let audience_ok = match claims.get("aud") {
        Some(Value::String(aud)) => aud == expected.audience,
        Some(Value::Array(auds)) => auds.iter().any(|a| a.as_str() == Some(expected.audience)),
        _ => false,
    };
    if !audience_ok {
        return Err(OidcVerifyError::AudienceMismatch);
    }
    // With multiple audiences OIDC requires azp to name this client.
    if let Some(Value::Array(auds)) = claims.get("aud") {
        if auds.len() > 1 && claims.get("azp").and_then(Value::as_str) != Some(expected.audience) {
            return Err(OidcVerifyError::AudienceMismatch);
        }
    }
    let exp = claims
        .get("exp")
        .and_then(Value::as_i64)
        .ok_or(OidcVerifyError::MalformedToken)?;
    if expected.now_unix > exp + CLOCK_SKEW_SECS {
        return Err(OidcVerifyError::Expired);
    }
    if let Some(nbf) = claims.get("nbf").and_then(Value::as_i64) {
        if expected.now_unix + CLOCK_SKEW_SECS < nbf {
            return Err(OidcVerifyError::NotYetValid);
        }
    }
    if let Some(iat) = claims.get("iat").and_then(Value::as_i64) {
        if iat > expected.now_unix + CLOCK_SKEW_SECS {
            return Err(OidcVerifyError::NotYetValid);
        }
    }
    let nonce = claims
        .get("nonce")
        .and_then(Value::as_str)
        .ok_or(OidcVerifyError::NonceMismatch)?;
    let nonce_digest = Sha256::digest(nonce.as_bytes());
    let nonce_hash = crate::security::hex_encode(&nonce_digest);
    if !crate::security::constant_time_eq(&nonce_hash, expected.nonce_hash) {
        return Err(OidcVerifyError::NonceMismatch);
    }
    let subject = claims
        .get("sub")
        .and_then(Value::as_str)
        .filter(|sub| !sub.is_empty())
        .ok_or(OidcVerifyError::MissingSubject)?
        .to_string();
    Ok(VerifiedIdToken {
        subject,
        email: claims
            .get("email")
            .and_then(Value::as_str)
            .map(|email| email.to_ascii_lowercase()),
        email_verified: claims
            .get("email_verified")
            .and_then(Value::as_bool)
            .unwrap_or(false),
        display_name: claims
            .get("name")
            .and_then(Value::as_str)
            .map(|name| name.to_string()),
        claims,
    })
}

/// In-process JWKS key cache, keyed by `(jwks_uri, kid)`. A single global
/// instance is enough: DiffViet talks to one configured issuer, and entries
/// expire after [`JWKS_CACHE_TTL`] so provider key rotation is picked up
/// even without a cache miss.
pub struct JwksCache {
    entries: Mutex<HashMap<(String, String), (Instant, RsaPublicKey)>>,
}

impl JwksCache {
    pub fn new() -> Self {
        Self {
            entries: Mutex::new(HashMap::new()),
        }
    }

    pub fn get(&self, jwks_uri: &str, kid: &str) -> Option<RsaPublicKey> {
        let entries = self.entries.lock().ok()?;
        let (fetched_at, key) = entries.get(&(jwks_uri.to_string(), kid.to_string()))?;
        if fetched_at.elapsed() > JWKS_CACHE_TTL {
            return None;
        }
        Some(key.clone())
    }

    /// Cache every usable RSA key from a fetched JWKS document.
    pub fn insert_jwks(&self, jwks_uri: &str, jwks: &Value) {
        let Some(keys) = jwks.get("keys").and_then(Value::as_array) else {
            return;
        };
        let Ok(mut entries) = self.entries.lock() else {
            return;
        };
        // Bound memory: a hostile/broken provider cannot grow this without
        // limit; the configured issuer is operator-chosen, but stay safe.
        if entries.len() > 64 {
            entries.clear();
        }
        for jwk in keys {
            let Some(kid) = jwk.get("kid").and_then(Value::as_str) else {
                continue;
            };
            if let Ok(key) = rsa_key_from_jwk(jwk) {
                entries.insert(
                    (jwks_uri.to_string(), kid.to_string()),
                    (Instant::now(), key),
                );
            }
        }
    }
}

impl Default for JwksCache {
    fn default() -> Self {
        Self::new()
    }
}

pub fn global_jwks_cache() -> &'static JwksCache {
    static CACHE: std::sync::OnceLock<JwksCache> = std::sync::OnceLock::new();
    CACHE.get_or_init(JwksCache::new)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rsa::traits::PublicKeyParts;
    use rsa::RsaPrivateKey;
    use serde_json::json;

    const ISSUER: &str = "https://issuer.example.test";
    const AUDIENCE: &str = "diffviet-client";
    const NONCE: &str = "test-nonce-value";
    const NOW: i64 = 1_800_000_000;

    fn b64url(bytes: &[u8]) -> String {
        URL_SAFE_NO_PAD.encode(bytes)
    }

    /// Generate a fresh RSA keypair, a JWKS document for it, and a signer
    /// that mints id_tokens with the given claims — no network involved.
    #[derive(Clone)]
    struct Fixture {
        private: RsaPrivateKey,
        jwks: Value,
    }

    /// One shared keypair for all tests (2048-bit generation is the slow
    /// part); `fresh_fixture` is only for the wrong-key test.
    fn fixture() -> Fixture {
        static SHARED: std::sync::OnceLock<Fixture> = std::sync::OnceLock::new();
        SHARED.get_or_init(fresh_fixture).clone()
    }

    fn fresh_fixture() -> Fixture {
        let mut rng = rsa::rand_core::OsRng;
        let private = RsaPrivateKey::new(&mut rng, 2048).expect("generate RSA key");
        let public = private.to_public_key();
        let jwks = json!({
            "keys": [{
                "kty": "RSA",
                "kid": "test-key-1",
                "use": "sig",
                "alg": "RS256",
                "n": b64url(&public.n().to_bytes_be()),
                "e": b64url(&public.e().to_bytes_be()),
            }]
        });
        Fixture { private, jwks }
    }

    impl Fixture {
        fn sign(&self, header: Value, claims: Value) -> String {
            let signing_input = format!(
                "{}.{}",
                b64url(header.to_string().as_bytes()),
                b64url(claims.to_string().as_bytes())
            );
            let digest = Sha256::digest(signing_input.as_bytes());
            let scheme = Pkcs1v15Sign {
                hash_len: Some(digest.len()),
                prefix: SHA256_DIGEST_INFO_PREFIX.into(),
            };
            let signature = self.private.sign(scheme, &digest).expect("sign token");
            format!("{signing_input}.{}", b64url(&signature))
        }

        fn token(&self, claims: Value) -> String {
            self.sign(
                json!({"alg": "RS256", "kid": "test-key-1", "typ": "JWT"}),
                claims,
            )
        }
    }

    fn valid_claims() -> Value {
        json!({
            "iss": ISSUER,
            "aud": AUDIENCE,
            "sub": "user-123",
            "email": "User@Example.test",
            "email_verified": true,
            "name": "Test User",
            "nonce": NONCE,
            "iat": NOW - 10,
            "exp": NOW + 600,
        })
    }

    fn expected() -> ExpectedClaims<'static> {
        // Leak the nonce hash so the fixture can hand out a 'static ref.
        let hash = crate::security::hash_token(NONCE);
        ExpectedClaims {
            issuer: ISSUER,
            audience: AUDIENCE,
            nonce_hash: Box::leak(hash.into_boxed_str()),
            now_unix: NOW,
        }
    }

    #[test]
    fn valid_token_verifies() {
        let fx = fixture();
        let token = fx.token(valid_claims());
        let verified = verify_id_token(&token, &fx.jwks, &expected()).expect("valid token");
        assert_eq!(verified.subject, "user-123");
        assert_eq!(verified.email.as_deref(), Some("user@example.test"));
        assert!(verified.email_verified);
    }

    #[test]
    fn tampered_payload_fails_signature() {
        let fx = fixture();
        let token = fx.token(valid_claims());
        let mut claims = valid_claims();
        claims["sub"] = json!("attacker");
        let forged = format!(
            "{}.{}.{}",
            token.split('.').next().unwrap(),
            b64url(claims.to_string().as_bytes()),
            token.rsplit('.').next().unwrap()
        );
        assert_eq!(
            verify_id_token(&forged, &fx.jwks, &expected()).unwrap_err(),
            OidcVerifyError::BadSignature
        );
    }

    #[test]
    fn token_signed_by_other_key_fails() {
        let fx = fixture();
        let other = fresh_fixture();
        let token = other.token(valid_claims());
        assert_eq!(
            verify_id_token(&token, &fx.jwks, &expected()).unwrap_err(),
            OidcVerifyError::BadSignature
        );
    }

    #[test]
    fn expired_and_wrong_audience_and_wrong_issuer_rejected() {
        let fx = fixture();
        let mut claims = valid_claims();
        claims["exp"] = json!(NOW - 3600);
        assert_eq!(
            verify_id_token(&fx.token(claims), &fx.jwks, &expected()).unwrap_err(),
            OidcVerifyError::Expired
        );
        let mut claims = valid_claims();
        claims["aud"] = json!("someone-else");
        assert_eq!(
            verify_id_token(&fx.token(claims), &fx.jwks, &expected()).unwrap_err(),
            OidcVerifyError::AudienceMismatch
        );
        let mut claims = valid_claims();
        claims["iss"] = json!("https://evil.example.test");
        assert_eq!(
            verify_id_token(&fx.token(claims), &fx.jwks, &expected()).unwrap_err(),
            OidcVerifyError::IssuerMismatch
        );
        let mut claims = valid_claims();
        claims["nonce"] = json!("replayed-nonce");
        assert_eq!(
            verify_id_token(&fx.token(claims), &fx.jwks, &expected()).unwrap_err(),
            OidcVerifyError::NonceMismatch
        );
    }

    #[test]
    fn alg_none_and_hs256_and_unknown_kid_rejected() {
        let fx = fixture();
        let none_token = format!(
            "{}.{}.",
            b64url(json!({"alg": "none", "typ": "JWT"}).to_string().as_bytes()),
            b64url(valid_claims().to_string().as_bytes())
        );
        assert_eq!(
            verify_id_token(&none_token, &fx.jwks, &expected()).unwrap_err(),
            OidcVerifyError::UnsupportedAlgorithm
        );
        let hs_token = fx.sign(
            json!({"alg": "HS256", "kid": "test-key-1", "typ": "JWT"}),
            valid_claims(),
        );
        assert_eq!(
            verify_id_token(&hs_token, &fx.jwks, &expected()).unwrap_err(),
            OidcVerifyError::UnsupportedAlgorithm
        );
        let unknown_kid = fx.sign(
            json!({"alg": "RS256", "kid": "rotated-away", "typ": "JWT"}),
            valid_claims(),
        );
        assert_eq!(
            verify_id_token(&unknown_kid, &fx.jwks, &expected()).unwrap_err(),
            OidcVerifyError::UnknownKey
        );
    }

    #[test]
    fn jwks_cache_round_trip() {
        let fx = fixture();
        let cache = JwksCache::new();
        assert!(cache
            .get("https://issuer.example.test/jwks", "test-key-1")
            .is_none());
        cache.insert_jwks("https://issuer.example.test/jwks", &fx.jwks);
        let key = cache
            .get("https://issuer.example.test/jwks", "test-key-1")
            .expect("cached key");
        let token = fx.token(valid_claims());
        assert!(verify_id_token_with_key(&token, &key, &expected()).is_ok());
    }
}
