//! AI diff summary (#69): OpenAI-compatible chat completions or Gemini
//! generateContent, configured purely by env and OFF by default (missing
//! provider/key/model = 503). Consent is enforced server-side on every
//! request: without `consent: true` for this exact payload the provider
//! is never called (403 ai_consent_required). Payload is capped, the
//! caller must be signed in, requests are rate-limited per account, and
//! neither content nor keys are ever logged or stored.

use axum::extract::State;
use axum::http::{HeaderMap, Method, StatusCode};
use axum::response::Response;
use axum::routing::{get, post};
use axum::Router;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::error::{ApiError, ApiResult};
use crate::{authenticate, json_response, require_verified, AppJson, AppState};

const MAX_SAMPLE_LINES: usize = 80;
const MAX_LINE_CHARS: usize = 500;
const MAX_SUMMARY_CHARS: usize = 4_000;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/ai/status", get(status))
        .route("/api/v1/ai/summarize", post(summarize))
}

/// Public status for the web UI (never exposes the key or base URL host
/// beyond the provider kind the consent dialog must name).
async fn status(State(state): State<AppState>) -> Response {
    let ai = &state.config.ai;
    json_response(
        StatusCode::OK,
        json!({
            "enabled": ai.is_enabled(),
            "provider": if ai.is_enabled() { ai.provider.clone() } else { None },
            "model": if ai.is_enabled() { ai.model.clone() } else { None },
            "maxInputChars": ai.max_input_chars,
            "requiresConsent": true,
            "requiresAuth": true,
        }),
        &[],
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Stats {
    added: i64,
    removed: i64,
    changed: i64,
    unchanged: i64,
    hunks: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SummarizeRequest {
    /// Must be exactly true for THIS request; there is no remembered
    /// consent server-side.
    consent: Option<bool>,
    locale: Option<String>,
    left_name: Option<String>,
    right_name: Option<String>,
    stats: Stats,
    sample_lines: Vec<String>,
}

fn ai_not_configured() -> ApiError {
    ApiError::new(
        StatusCode::SERVICE_UNAVAILABLE,
        "ai_not_configured",
        "AI summary is not configured on this server.",
    )
}

fn validate(body: &SummarizeRequest, max_input_chars: usize) -> ApiResult<String> {
    for value in [
        body.stats.added,
        body.stats.removed,
        body.stats.changed,
        body.stats.unchanged,
        body.stats.hunks,
    ] {
        if !(0..=10_000_000).contains(&value) {
            return Err(ApiError::validation("stats values are out of range."));
        }
    }
    if body.sample_lines.len() > MAX_SAMPLE_LINES {
        return Err(ApiError::payload_too_large(
            "Too many sample lines for AI summary.",
        ));
    }
    let mut total = 0usize;
    for line in &body.sample_lines {
        if line.chars().count() > MAX_LINE_CHARS {
            return Err(ApiError::payload_too_large(
                "A sample line exceeds the AI summary size cap.",
            ));
        }
        total += line.chars().count();
    }
    let left = body.left_name.as_deref().unwrap_or("left");
    let right = body.right_name.as_deref().unwrap_or("right");
    if left.chars().count() > 200 || right.chars().count() > 200 {
        return Err(ApiError::validation("File names are too long."));
    }
    total += left.chars().count() + right.chars().count();
    if total > max_input_chars {
        return Err(ApiError::payload_too_large(
            "Payload exceeds the AI summary input cap.",
        ));
    }
    let locale = match body.locale.as_deref() {
        Some("en") => "English",
        Some("zh") => "Chinese",
        _ => "Vietnamese",
    };
    Ok(format!(
        "Summarize this diff in {locale} in at most 5 short sentences. \
         Describe what changed and any risk; do not invent content beyond \
         the sample. Files: {left} -> {right}. Stats: +{} added, -{} \
         removed, {} changed, {} unchanged, {} hunks.\nSample changed lines:\n{}",
        body.stats.added,
        body.stats.removed,
        body.stats.changed,
        body.stats.unchanged,
        body.stats.hunks,
        body.sample_lines.join("\n")
    ))
}

async fn summarize(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    AppJson(body): AppJson<SummarizeRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    require_verified(&auth.account)?;
    if !state.config.ai.is_enabled() {
        return Err(ai_not_configured());
    }
    // Consent gate runs before any provider call and before payload use.
    if body.consent != Some(true) {
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "ai_consent_required",
            "Explicit consent for this request is required before content is sent to the AI provider.",
        ));
    }
    let prompt = validate(&body, state.config.ai.max_input_chars)?;
    state.limiter.check(
        &format!("ai:{}", auth.account.id),
        state.config.ai.rate_limit,
        state.config.ai.rate_window_secs,
    )?;
    let summary = call_provider(&state, &prompt).await?;
    let summary: String = summary.chars().take(MAX_SUMMARY_CHARS).collect();
    if summary.trim().is_empty() {
        return Err(provider_error());
    }
    Ok(json_response(
        StatusCode::OK,
        json!({
            "summary": summary,
            "provider": state.config.ai.provider,
            "model": state.config.ai.model,
        }),
        &[],
    ))
}

fn provider_error() -> ApiError {
    ApiError::new(
        StatusCode::BAD_GATEWAY,
        "ai_provider_error",
        "The AI provider could not complete the request.",
    )
}

async fn call_provider(state: &AppState, prompt: &str) -> ApiResult<String> {
    let ai = &state.config.ai;
    let key = ai.api_key.as_deref().unwrap_or_default();
    let model = ai.model.as_deref().unwrap_or_default();
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(ai.timeout_secs.max(1)))
        .build()
        .map_err(|_| provider_error())?;
    let response = match ai.provider.as_deref() {
        Some("gemini") => client
            .post(format!(
                "{}/models/{}:generateContent",
                ai.base_url, model
            ))
            // Key in header, never in the URL (URLs get logged).
            .header("x-goog-api-key", key)
            .json(&json!({
                "contents": [{ "parts": [{ "text": prompt }] }],
                "generationConfig": { "maxOutputTokens": 1024, "temperature": 0.2 },
            }))
            .send()
            .await
            .map_err(|_| provider_error())?,
        _ => client
            .post(format!("{}/chat/completions", ai.base_url))
            .bearer_auth(key)
            .json(&json!({
                "model": model,
                "messages": [
                    { "role": "system", "content": "You summarize code/text diffs concisely and factually." },
                    { "role": "user", "content": prompt },
                ],
                "max_tokens": 1024,
                "temperature": 0.2,
            }))
            .send()
            .await
            .map_err(|_| provider_error())?,
    };
    if !response.status().is_success() {
        tracing::warn!(
            provider = ai.provider.as_deref().unwrap_or_default(),
            status = response.status().as_u16(),
            "ai provider request failed"
        );
        return Err(provider_error());
    }
    let body: Value = response.json().await.map_err(|_| provider_error())?;
    let text = if ai.provider.as_deref() == Some("gemini") {
        body.pointer("/candidates/0/content/parts")
            .and_then(|parts| parts.as_array())
            .map(|parts| {
                parts
                    .iter()
                    .filter_map(|part| part.get("text").and_then(|v| v.as_str()))
                    .collect::<Vec<_>>()
                    .join("")
            })
    } else {
        body.pointer("/choices/0/message/content")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
    };
    text.filter(|t| !t.trim().is_empty())
        .ok_or_else(provider_error)
}
