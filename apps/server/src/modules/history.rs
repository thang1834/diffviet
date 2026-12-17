//! History module: synced diff history as client-encrypted blobs with
//! folders and optimistic version checks. Ownership is strict: another
//! account's item is indistinguishable from a missing one (404).

use axum::extract::{Path, State};
use axum::http::{HeaderMap, Method, StatusCode};
use axum::response::Response;
use axum::routing::{delete, get};
use axum::Router;
use chrono::Utc;
use serde::Deserialize;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::{ApiError, ApiResult};
use crate::models::{HistoryFolder, HistoryItem};
use crate::security::{decode_base64_blob, encode_base64, validate_optional_text};
use crate::{authenticate, json_response, plan_of, AppJson, AppState};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/history", get(list_history).post(create_history))
        .route(
            "/api/v1/history/folders",
            get(list_folders).post(create_folder),
        )
        .route("/api/v1/history/folders/{id}", delete(delete_folder))
        .route(
            "/api/v1/history/{id}",
            get(get_history).patch(patch_history).delete(delete_history),
        )
}

const FORMAT_KINDS: &[&str] = &[
    "text",
    "code",
    "json",
    "yaml",
    "csv",
    "excel",
    "pdf",
    "image",
    "word",
    "powerpoint",
    "archive",
    "folder",
    "other",
];

pub fn history_metadata_json(item: &HistoryItem) -> Value {
    json!({
        "id": item.id,
        "title": item.title,
        "formatKind": item.format_kind,
        "folderId": item.folder_id,
        "blobFormatVersion": item.blob_format_version,
        "blobSize": item.encrypted_blob.len(),
        "version": item.version,
        "createdAt": item.created_at,
        "updatedAt": item.updated_at,
    })
}

pub fn folder_json(folder: &HistoryFolder) -> Value {
    json!({
        "id": folder.id,
        "name": folder.name,
        "createdAt": folder.created_at,
        "updatedAt": folder.updated_at,
    })
}

fn history_not_found() -> ApiError {
    ApiError::not_found("history_item_not_found", "History item does not exist.")
}

fn validate_format_kind(raw: &str) -> ApiResult<String> {
    let kind = raw.trim().to_ascii_lowercase();
    if FORMAT_KINDS.contains(&kind.as_str()) {
        Ok(kind)
    } else {
        Err(ApiError::validation(format!(
            "formatKind must be one of: {}.",
            FORMAT_KINDS.join(", ")
        )))
    }
}

async fn validate_folder(
    state: &AppState,
    owner_id: Uuid,
    folder_id: Option<Uuid>,
) -> ApiResult<Option<Uuid>> {
    match folder_id {
        None => Ok(None),
        Some(id) => {
            if state.store.get_folder(id, owner_id).await?.is_some() {
                Ok(Some(id))
            } else {
                Err(ApiError::not_found(
                    "folder_not_found",
                    "Folder does not exist.",
                ))
            }
        }
    }
}

/// Resolve a folder reference given either as an id (must be owned) or as
/// a name (find-or-create for the owner).
async fn resolve_folder(
    state: &AppState,
    owner_id: Uuid,
    folder_id: Option<Uuid>,
    folder_name: &Option<String>,
) -> ApiResult<Option<Uuid>> {
    if folder_id.is_some() {
        return validate_folder(state, owner_id, folder_id).await;
    }
    let Some(name) = validate_optional_text(folder_name, "folder", 100)? else {
        return Ok(None);
    };
    let existing = state.store.list_folders(owner_id).await?;
    if let Some(folder) = existing.iter().find(|f| f.name == name) {
        return Ok(Some(folder.id));
    }
    let now = Utc::now();
    let folder = state
        .store
        .create_folder(HistoryFolder {
            id: Uuid::new_v4(),
            owner_id,
            name,
            created_at: now,
            updated_at: now,
        })
        .await?;
    Ok(Some(folder.id))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateHistoryRequest {
    encrypted_blob: String,
    blob_format_version: Option<i32>,
    title: Option<String>,
    format_kind: String,
    folder_id: Option<Uuid>,
    /// Folder name (find-or-create); the web client sends this form.
    folder: Option<String>,
}

async fn create_history(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    AppJson(body): AppJson<CreateHistoryRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let blob = decode_base64_blob(&body.encrypted_blob, "encryptedBlob")?;
    let format_version = body.blob_format_version.unwrap_or(1);
    if format_version < 1 {
        return Err(ApiError::validation(
            "blobFormatVersion must be at least 1.",
        ));
    }
    let title = validate_optional_text(&body.title, "title", 200)?;
    let format_kind = validate_format_kind(&body.format_kind)?;
    let folder_id = resolve_folder(&state, auth.account.id, body.folder_id, &body.folder).await?;
    let plan = plan_of(&state, auth.account.id).await?;
    let limits = state.config.limits_for_plan(&plan);
    if blob.len() > limits.history_max_blob_bytes {
        return Err(ApiError::payload_too_large(format!(
            "History blob exceeds the {plan} plan limit of {} bytes.",
            limits.history_max_blob_bytes
        )));
    }
    let count = state.store.count_history(auth.account.id).await?;
    if count >= limits.history_max_count {
        return Err(ApiError::quota(format!(
            "History item limit reached for the {plan} plan ({count}/{}).",
            limits.history_max_count
        )));
    }
    let now = Utc::now();
    let item = state
        .store
        .create_history(HistoryItem {
            id: Uuid::new_v4(),
            owner_id: auth.account.id,
            encrypted_blob: blob,
            blob_format_version: format_version,
            title,
            format_kind,
            folder_id,
            version: 1,
            created_at: now,
            updated_at: now,
        })
        .await?;
    let mut payload = history_metadata_json(&item);
    payload["encryptedBlob"] = json!(encode_base64(&item.encrypted_blob));
    Ok(json_response(StatusCode::CREATED, payload, &[]))
}

async fn list_history(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let items = state.store.list_history(auth.account.id).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "history": items.iter().map(history_metadata_json).collect::<Vec<_>>() }),
        &[],
    ))
}

async fn get_history(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<Uuid>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let item = state
        .store
        .get_history(id, auth.account.id)
        .await?
        .ok_or_else(history_not_found)?;
    let mut payload = history_metadata_json(&item);
    payload["encryptedBlob"] = json!(encode_base64(&item.encrypted_blob));
    Ok(json_response(StatusCode::OK, payload, &[]))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PatchHistoryRequest {
    encrypted_blob: Option<String>,
    blob_format_version: Option<i32>,
    title: Option<String>,
    format_kind: Option<String>,
    folder_id: Option<Uuid>,
    folder: Option<String>,
    clear_folder: Option<bool>,
    version: Option<i64>,
}

async fn patch_history(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<Uuid>,
    AppJson(body): AppJson<PatchHistoryRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let mut item = state
        .store
        .get_history(id, auth.account.id)
        .await?
        .ok_or_else(history_not_found)?;
    if let Some(blob_raw) = &body.encrypted_blob {
        let blob = decode_base64_blob(blob_raw, "encryptedBlob")?;
        let plan = plan_of(&state, auth.account.id).await?;
        let limits = state.config.limits_for_plan(&plan);
        if blob.len() > limits.history_max_blob_bytes {
            return Err(ApiError::payload_too_large(format!(
                "History blob exceeds the {plan} plan limit of {} bytes.",
                limits.history_max_blob_bytes
            )));
        }
        item.encrypted_blob = blob;
    }
    if let Some(format_version) = body.blob_format_version {
        if format_version < 1 {
            return Err(ApiError::validation(
                "blobFormatVersion must be at least 1.",
            ));
        }
        item.blob_format_version = format_version;
    }
    if body.title.is_some() {
        item.title = validate_optional_text(&body.title, "title", 200)?;
    }
    if let Some(format_kind) = &body.format_kind {
        item.format_kind = validate_format_kind(format_kind)?;
    }
    if body.clear_folder == Some(true) {
        item.folder_id = None;
    } else if body.folder_id.is_some() || body.folder.is_some() {
        item.folder_id =
            resolve_folder(&state, auth.account.id, body.folder_id, &body.folder).await?;
    }
    item.updated_at = Utc::now();
    let updated = state.store.update_history(item, body.version).await?;
    let Some(updated) = updated else {
        return Err(history_not_found());
    };
    let mut payload = history_metadata_json(&updated);
    payload["encryptedBlob"] = json!(encode_base64(&updated.encrypted_blob));
    Ok(json_response(StatusCode::OK, payload, &[]))
}

async fn delete_history(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<Uuid>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    if !state.store.delete_history(id, auth.account.id).await? {
        return Err(history_not_found());
    }
    Ok(json_response(
        StatusCode::OK,
        json!({ "status": "ok", "deleted": true }),
        &[],
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateFolderRequest {
    name: String,
}

async fn create_folder(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    AppJson(body): AppJson<CreateFolderRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let name = validate_optional_text(&Some(body.name), "name", 100)?
        .ok_or_else(|| ApiError::validation("name is required."))?;
    let now = Utc::now();
    let folder = state
        .store
        .create_folder(HistoryFolder {
            id: Uuid::new_v4(),
            owner_id: auth.account.id,
            name,
            created_at: now,
            updated_at: now,
        })
        .await?;
    Ok(json_response(
        StatusCode::CREATED,
        folder_json(&folder),
        &[],
    ))
}

async fn list_folders(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let folders = state.store.list_folders(auth.account.id).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "folders": folders.iter().map(folder_json).collect::<Vec<_>>() }),
        &[],
    ))
}

async fn delete_folder(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<Uuid>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    if !state.store.delete_folder(id, auth.account.id).await? {
        return Err(ApiError::not_found(
            "folder_not_found",
            "Folder does not exist.",
        ));
    }
    Ok(json_response(
        StatusCode::OK,
        json!({ "status": "ok", "deleted": true }),
        &[],
    ))
}
