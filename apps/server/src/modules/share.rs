//! Share module: client-encrypted share links with expiry, optional
//! password gate (Argon2id hash server-side), view limits, owner revoke and
//! encrypted line comments. The server never sees plaintext or the
//! decryption key (URL fragment).

use axum::extract::{Path, State};
use axum::http::{HeaderMap, Method, StatusCode};
use axum::response::Response;
use axum::routing::{delete, get, post};
use axum::Router;
use chrono::{Duration, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::{ApiError, ApiResult};
use crate::models::{Share, ShareComment};
use crate::security::{
    client_ip, decode_base64_blob, encode_base64, hash_password, random_share_id,
    validate_optional_text, verify_password,
};
use crate::{authenticate, json_response, plan_of, require_verified, AppJson, AppState};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/shares", post(create_share).get(list_shares))
        .route(
            "/api/v1/shares/{id}",
            get(get_share).patch(patch_share).delete(delete_share),
        )
        .route(
            "/api/v1/shares/{id}/comments",
            get(list_comments).post(create_comment),
        )
        .route(
            "/api/v1/shares/{id}/comments/{comment_id}",
            delete(delete_comment),
        )
}

pub fn share_metadata_json(share: &Share) -> Value {
    json!({
        "id": share.id,
        "title": share.title,
        "blobFormatVersion": share.blob_format_version,
        "blobSize": share.encrypted_blob.len(),
        "passwordProtected": share.password_hash.is_some(),
        "maxViews": share.max_views,
        "viewCount": share.view_count,
        "expired": share.expires_at <= Utc::now() || share.blob_cleared,
        "expiresAt": share.expires_at,
        "createdAt": share.created_at,
        "updatedAt": share.updated_at,
        "workspaceId": share.workspace_id,
        "visibility": share.visibility,
    })
}

fn share_not_found() -> ApiError {
    ApiError::not_found("share_not_found", "Share link does not exist.")
}

fn validate_expiry_days(days: i64) -> ApiResult<i64> {
    if (1..=90).contains(&days) {
        Ok(days)
    } else {
        Err(ApiError::validation(
            "expiresInDays must be between 1 and 90 (undecided assumption).",
        ))
    }
}

fn validate_max_views(max_views: Option<i64>) -> ApiResult<Option<i64>> {
    match max_views {
        Some(value) if value < 1 => Err(ApiError::validation("maxViews must be at least 1.")),
        other => Ok(other),
    }
}

fn validate_share_password(password: &str) -> ApiResult<()> {
    if password.chars().count() < 4 || password.chars().count() > 128 {
        return Err(ApiError::validation(
            "Share password must be between 4 and 128 characters.",
        ));
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateShareRequest {
    workspace_id: Option<String>,
    visibility: Option<String>,
    encrypted_blob: String,
    blob_format_version: Option<i32>,
    title: Option<String>,
    expires_in_days: Option<i64>,
    password: Option<String>,
    max_views: Option<i64>,
}

async fn create_share(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    AppJson(body): AppJson<CreateShareRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    require_verified(&auth.account)?;
    state.limiter.check(
        &format!("share-create:{}", auth.account.id),
        state.config.share_create_rate_limit,
        state.config.share_create_rate_window_secs,
    )?;
    let blob = decode_base64_blob(&body.encrypted_blob, "encryptedBlob")?;
    let format_version = body.blob_format_version.unwrap_or(1);
    if format_version < 1 {
        return Err(ApiError::validation(
            "blobFormatVersion must be at least 1.",
        ));
    }
    let title = validate_optional_text(&body.title, "title", 200)?;
    let expires_days = validate_expiry_days(
        body.expires_in_days
            .unwrap_or(state.config.share_default_expiry_days),
    )?;
    let max_views = validate_max_views(body.max_views)?;
    let password_hash = match &body.password {
        Some(password) if !password.is_empty() => {
            validate_share_password(password)?;
            Some(hash_password(password)?)
        }
        _ => None,
    };
    let plan = plan_of(&state, auth.account.id).await?;
    let limits = state.config.limits_for_plan(&plan);
    if blob.len() > limits.share_max_blob_bytes {
        return Err(ApiError::payload_too_large(format!(
            "Share blob exceeds the {plan} plan limit of {} bytes.",
            limits.share_max_blob_bytes
        )));
    }
    let now = Utc::now();
    let active = state
        .store
        .count_active_shares(auth.account.id, now)
        .await?;
    if active >= limits.share_max_count {
        return Err(ApiError::quota(format!(
            "Active share limit reached for the {plan} plan ({active}/{}).",
            limits.share_max_count
        )));
    }
    let visibility = body.visibility.clone().unwrap_or_else(|| {
        if body.workspace_id.is_some() {
            "team".to_string()
        } else {
            "link".to_string()
        }
    });
    if visibility != "link" && visibility != "team" {
        return Err(ApiError::validation("visibility must be link or team."));
    }
    let workspace_id = match &body.workspace_id {
        Some(raw) => {
            let parsed: Uuid = raw
                .parse()
                .map_err(|_| ApiError::validation("workspaceId must be a UUID."))?;
            crate::modules::phase4::team_role(&state, raw, auth.account.id)
                .await?
                .ok_or_else(ApiError::forbidden)?;
            Some(parsed)
        }
        None => None,
    };
    if visibility == "team" && workspace_id.is_none() {
        return Err(ApiError::validation(
            "workspaceId is required for team visibility.",
        ));
    }
    let share = state
        .store
        .create_share(Share {
            id: random_share_id(),
            owner_id: auth.account.id,
            encrypted_blob: blob,
            blob_format_version: format_version,
            title,
            password_hash,
            max_views,
            view_count: 0,
            blob_cleared: false,
            expires_at: now + Duration::days(expires_days),
            created_at: now,
            updated_at: now,
            workspace_id,
            visibility,
        })
        .await?;
    if let Some(team_id) = share.workspace_id {
        crate::modules::phase4::emit_webhooks(
            &state,
            Some(&team_id.to_string()),
            "share.grant_created",
            serde_json::json!({"teamId": team_id, "shareId": share.id}),
        )
        .await;
    }
    Ok(json_response(
        StatusCode::CREATED,
        share_metadata_json(&share),
        &[],
    ))
}

async fn list_shares(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let shares = state.store.list_shares(auth.account.id).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "shares": shares.iter().map(share_metadata_json).collect::<Vec<_>>() }),
        &[],
    ))
}

/// Shared gate for reading a share or its comments: existence, expiry
/// (blob hard-cleared on first expired access), password. Does not count
/// a view; the caller decides.
async fn gate_share(state: &AppState, headers: &HeaderMap, id: &str) -> ApiResult<Share> {
    gate_share_perm(state, headers, id, "view").await
}

async fn gate_share_perm(
    state: &AppState,
    headers: &HeaderMap,
    id: &str,
    needed: &str,
) -> ApiResult<Share> {
    state.limiter.check(
        &format!("share-view:{}:{id}", client_ip(headers)),
        state.config.share_view_rate_limit,
        state.config.share_view_rate_window_secs,
    )?;
    let share = state
        .store
        .get_share(id)
        .await?
        .ok_or_else(share_not_found)?;
    if share.expires_at <= Utc::now() || share.blob_cleared {
        if !share.blob_cleared {
            state.store.clear_share_blob(id).await?;
        }
        return Err(ApiError::gone("share_expired", "Share link has expired."));
    }
    if share.visibility == "team" {
        // Team shares require a signed-in member/grantee with enough permission.
        let auth = authenticate(state, headers, &Method::GET)
            .await
            .map_err(|_| ApiError::forbidden())?;
        let perm =
            crate::modules::phase4::share_permission(state, &share, Some(auth.account.id)).await?;
        let rank = |p: &str| match p {
            "view" => 1,
            "comment" => 2,
            "edit" => 3,
            _ => 0,
        };
        if rank(perm.as_deref().unwrap_or("")) < rank(needed) {
            return Err(ApiError::forbidden());
        }
    }
    if let Some(password_hash) = &share.password_hash {
        let presented = headers
            .get("x-share-password")
            .and_then(|v| v.to_str().ok())
            .unwrap_or_default();
        if presented.is_empty() {
            return Err(ApiError::new(
                StatusCode::UNAUTHORIZED,
                "share_password_required",
                "This share is password protected.",
            ));
        }
        if !verify_password(presented, password_hash) {
            return Err(ApiError::new(
                StatusCode::UNAUTHORIZED,
                "share_password_invalid",
                "Share password is incorrect.",
            ));
        }
    }
    Ok(share)
}

async fn get_share(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<Response> {
    let share = gate_share(&state, &headers, &id).await?;
    if let Some(max_views) = share.max_views {
        if share.view_count >= max_views {
            return Err(ApiError::gone(
                "share_view_limit_reached",
                "Share link view limit has been reached.",
            ));
        }
    }
    // Only a successful read counts as a view (atomic in the store).
    let updated = state.store.increment_share_view(&id, Utc::now()).await?;
    let Some(updated) = updated else {
        // Lost a race against expiry or the view limit.
        let current = state
            .store
            .get_share(&id)
            .await?
            .ok_or_else(share_not_found)?;
        if current.expires_at <= Utc::now() || current.blob_cleared {
            return Err(ApiError::gone("share_expired", "Share link has expired."));
        }
        return Err(ApiError::gone(
            "share_view_limit_reached",
            "Share link view limit has been reached.",
        ));
    };
    let mut payload = share_metadata_json(&updated);
    payload["encryptedBlob"] = json!(encode_base64(&updated.encrypted_blob));
    Ok(json_response(StatusCode::OK, payload, &[]))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PatchShareRequest {
    workspace_id: Option<String>,
    visibility: Option<String>,
    expires_in_days: Option<i64>,
    max_views: Option<i64>,
    clear_max_views: Option<bool>,
    password: Option<String>,
    clear_password: Option<bool>,
    title: Option<String>,
}

async fn patch_share(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
    AppJson(body): AppJson<PatchShareRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let mut share = state
        .store
        .get_share(&id)
        .await?
        .ok_or_else(share_not_found)?;
    let perm =
        crate::modules::phase4::share_permission(&state, &share, Some(auth.account.id)).await?;
    if perm.as_deref() != Some("edit") {
        return Err(share_not_found());
    }
    if share.blob_cleared || share.expires_at <= Utc::now() {
        if !share.blob_cleared {
            state.store.clear_share_blob(&id).await?;
        }
        return Err(ApiError::gone(
            "share_expired",
            "Share link has expired and its blob was deleted.",
        ));
    }
    if let Some(days) = body.expires_in_days {
        share.expires_at = Utc::now() + Duration::days(validate_expiry_days(days)?);
    }
    if body.clear_max_views == Some(true) {
        share.max_views = None;
    } else if body.max_views.is_some() {
        share.max_views = validate_max_views(body.max_views)?;
    }
    if body.clear_password == Some(true) {
        share.password_hash = None;
    } else if let Some(password) = &body.password {
        if !password.is_empty() {
            validate_share_password(password)?;
            share.password_hash = Some(hash_password(password)?);
        }
    }
    if let Some(raw) = &body.workspace_id {
        let parsed: Uuid = raw
            .parse()
            .map_err(|_| ApiError::validation("workspaceId must be a UUID."))?;
        crate::modules::phase4::team_role(&state, raw, auth.account.id)
            .await?
            .ok_or_else(ApiError::forbidden)?;
        share.workspace_id = Some(parsed);
    }
    if let Some(visibility) = &body.visibility {
        if visibility != "link" && visibility != "team" {
            return Err(ApiError::validation("visibility must be link or team."));
        }
        if visibility == "team" && share.workspace_id.is_none() {
            return Err(ApiError::validation(
                "workspaceId is required for team visibility.",
            ));
        }
        share.visibility = visibility.clone();
    }
    if body.title.is_some() {
        share.title = validate_optional_text(&body.title, "title", 200)?;
    }
    share.updated_at = Utc::now();
    let share = state.store.update_share(share).await?;
    Ok(json_response(
        StatusCode::OK,
        share_metadata_json(&share),
        &[],
    ))
}

async fn delete_share(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let share = state
        .store
        .get_share(&id)
        .await?
        .ok_or_else(share_not_found)?;
    let perm =
        crate::modules::phase4::share_permission(&state, &share, Some(auth.account.id)).await?;
    if perm.as_deref() != Some("edit") {
        return Err(share_not_found());
    }
    let deleted = state.store.delete_share(&id, share.owner_id).await?;
    if !deleted {
        return Err(share_not_found());
    }
    Ok(json_response(
        StatusCode::OK,
        json!({ "status": "ok", "deleted": true }),
        &[],
    ))
}

// ---- comments --------------------------------------------------------------

fn comment_json(comment: &ShareComment) -> Value {
    json!({
        "id": comment.id,
        "shareId": comment.share_id,
        "encryptedBody": encode_base64(&comment.encrypted_body),
        "lineSide": comment.line_side,
        "lineNumber": comment.line_number,
        "authorName": comment.author_name,
        "createdAt": comment.created_at,
    })
}

async fn list_comments(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<Response> {
    gate_share(&state, &headers, &id).await?;
    let comments = state.store.list_comments(&id).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "comments": comments.iter().map(comment_json).collect::<Vec<_>>() }),
        &[],
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateCommentRequest {
    encrypted_body: String,
    line_side: String,
    line_number: i64,
    author_name: Option<String>,
}

async fn create_comment(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    AppJson(body): AppJson<CreateCommentRequest>,
) -> ApiResult<Response> {
    // Guests with the link may comment; team shares need comment permission.
    gate_share_perm(&state, &headers, &id, "comment").await?;
    state.limiter.check(
        &format!("comment:{}:{id}", client_ip(&headers)),
        state.config.comment_rate_limit,
        state.config.comment_rate_window_secs,
    )?;
    if body.line_side != "left" && body.line_side != "right" {
        return Err(ApiError::validation("lineSide must be left or right."));
    }
    if body.line_number < 1 {
        return Err(ApiError::validation("lineNumber must be at least 1."));
    }
    let encrypted_body = decode_base64_blob(&body.encrypted_body, "encryptedBody")?;
    if encrypted_body.len() > 64 * 1024 {
        return Err(ApiError::payload_too_large("Comment body is too large."));
    }
    let author_name = validate_optional_text(&body.author_name, "authorName", 80)?;
    let comment = state
        .store
        .create_comment(ShareComment {
            id: Uuid::new_v4(),
            share_id: id,
            encrypted_body,
            line_side: body.line_side,
            line_number: body.line_number,
            author_name,
            created_at: Utc::now(),
        })
        .await?;
    Ok(json_response(
        StatusCode::CREATED,
        comment_json(&comment),
        &[],
    ))
}

async fn delete_comment(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path((id, comment_id)): Path<(String, Uuid)>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let share = state
        .store
        .get_share(&id)
        .await?
        .ok_or_else(share_not_found)?;
    let perm =
        crate::modules::phase4::share_permission(&state, &share, Some(auth.account.id)).await?;
    if perm.as_deref() != Some("edit") {
        return Err(share_not_found());
    }
    let deleted = state.store.delete_comment(&id, comment_id).await?;
    if !deleted {
        return Err(ApiError::not_found(
            "comment_not_found",
            "Comment does not exist.",
        ));
    }
    Ok(json_response(
        StatusCode::OK,
        json!({ "status": "ok", "deleted": true }),
        &[],
    ))
}
