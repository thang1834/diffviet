//! Phase 4: teams/workspaces, team share grants, public API keys + server
//! diff API (deliberate privacy exception, content never stored), webhooks
//! (HMAC-signed, bounded retry), SSRF-guarded URL fetch, OIDC frame,
//! platform admin, shared comparison profiles and usage reporting.
//!
//! Records live in allowlisted JSONB tables via `Store::p4_*`. Secrets are
//! stored only as hashes (API keys, invite tokens); webhook signing keys are
//! derived from a server pepper so no webhook secret is stored at all.

use std::collections::BTreeMap;
use std::net::IpAddr;
use std::time::Duration as StdDuration;

use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, Method, StatusCode};
use axum::response::{IntoResponse, Redirect, Response};
use axum::routing::{delete, get, patch, post};
use axum::Router;
use chrono::{DateTime, Duration, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::error::{ApiError, ApiResult};
use crate::modules::identity::{upsert_oauth_account, OAuthProfile};
use crate::modules::oidc::{
    global_jwks_cache, token_kid, verify_id_token, verify_id_token_with_key, ExpectedClaims,
    OidcVerifyError, VerifiedIdToken,
};
use crate::modules::share::share_metadata_json;
use crate::security::{
    constant_time_eq, decode_base64_blob, hash_token, random_token, validate_email,
    validate_optional_text,
};
use crate::{
    account_json, authenticate, create_session, ensure_account_defaults, json_response, plan_of,
    require_verified, session_cookies, AppJson, AppState,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/teams", post(create_team).get(list_teams))
        .route("/api/v1/teams/{id}", get(get_team).patch(patch_team))
        .route("/api/v1/teams/{id}/members", get(list_members))
        .route(
            "/api/v1/teams/{id}/members/{account_id}",
            patch(patch_member).delete(delete_member),
        )
        .route("/api/v1/teams/{id}/invitations", post(invite_member))
        .route("/api/v1/teams/invitations/accept", post(accept_invitation))
        .route(
            "/api/v1/teams/{id}/share-grants",
            post(create_grant).get(list_grants),
        )
        .route(
            "/api/v1/teams/{id}/share-grants/{grant_id}",
            delete(delete_grant),
        )
        .route("/api/v1/teams/{id}/shares", get(team_shares))
        .route(
            "/api/v1/teams/{id}/profiles",
            post(create_profile).get(list_profiles),
        )
        .route(
            "/api/v1/teams/{id}/profiles/{profile_id}",
            patch(patch_profile).delete(delete_profile),
        )
        .route("/api/v1/teams/{id}/usage", get(team_usage))
        .route("/api/v1/api-keys", post(create_api_key).get(list_api_keys))
        .route("/api/v1/api-keys/{id}", delete(delete_api_key))
        .route("/api/v1/diff", post(public_diff))
        .route("/api/v1/diff/files", post(public_diff_files))
        .route("/api/v1/webhooks", post(create_webhook).get(list_webhooks))
        .route("/api/v1/webhooks/{id}", delete(delete_webhook))
        .route("/api/v1/webhooks/{id}/deliveries", get(webhook_deliveries))
        .route("/api/v1/webhooks/{id}/test", post(webhook_test))
        .route("/api/v1/url-fetch", post(url_fetch))
        .route("/api/v1/auth/oidc/status", get(oidc_status))
        .route("/api/v1/auth/oidc/start", get(oidc_start))
        .route("/api/v1/auth/oidc/callback", get(oidc_callback))
        .route(
            "/api/v1/integrations/github/connect",
            post(github_connect_frame),
        )
        .route("/api/v1/integrations/github", delete(github_disconnect))
        .route("/api/v1/admin/usage", get(admin_usage))
        .route("/api/v1/admin/accounts", get(admin_accounts))
        .route(
            "/api/v1/admin/accounts/{id}/limits",
            patch(admin_account_limits),
        )
        .route("/api/v1/admin/audit-logs", get(admin_audit_logs))
}

// ---- record helpers -------------------------------------------------------

fn s<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(Value::as_str).unwrap_or_default()
}
fn now() -> DateTime<Utc> {
    Utc::now()
}
fn new_id() -> String {
    Uuid::new_v4().to_string()
}
fn role_rank(role: &str) -> i32 {
    match role {
        "viewer" => 1,
        "member" => 2,
        "admin" => 3,
        "owner" => 4,
        _ => 0,
    }
}
fn valid_role(role: &str, allow_owner: bool) -> bool {
    matches!(role, "viewer" | "member" | "admin") || (allow_owner && role == "owner")
}

async fn membership(state: &AppState, team_id: &str, account_id: Uuid) -> ApiResult<Option<Value>> {
    let members = state.store.p4_list("team_members").await?;
    Ok(members
        .into_iter()
        .find(|m| s(m, "teamId") == team_id && s(m, "accountId") == account_id.to_string()))
}

pub async fn team_role(
    state: &AppState,
    team_id: &str,
    account_id: Uuid,
) -> ApiResult<Option<String>> {
    Ok(membership(state, team_id, account_id)
        .await?
        .map(|m| s(&m, "role").to_string()))
}

async fn require_team_role(
    state: &AppState,
    team_id: &str,
    account_id: Uuid,
    min_role: &str,
) -> ApiResult<String> {
    if state.store.p4_get("teams", team_id).await?.is_none() {
        return Err(ApiError::not_found(
            "team_not_found",
            "Team does not exist.",
        ));
    }
    let role = team_role(state, team_id, account_id)
        .await?
        .ok_or_else(ApiError::forbidden)?;
    if role_rank(&role) < role_rank(min_role) {
        return Err(ApiError::forbidden());
    }
    Ok(role)
}

/// Effective share permission for a signed-in account: owner/edit > comment
/// > view. Team visibility requires membership or an explicit grant.
pub async fn share_permission(
    state: &AppState,
    share: &crate::models::Share,
    account_id: Option<Uuid>,
) -> ApiResult<Option<String>> {
    if let Some(account_id) = account_id {
        if share.owner_id == account_id {
            return Ok(Some("edit".to_string()));
        }
    }
    let grants = state.store.p4_list("share_grants").await?;
    let mut best: Option<String> = None;
    let rank = |p: &str| match p {
        "view" => 1,
        "comment" => 2,
        "edit" => 3,
        _ => 0,
    };
    if let (Some(team_id), Some(account_id)) = (share.workspace_id, account_id) {
        if let Some(role) = team_role(state, &team_id.to_string(), account_id).await? {
            // Team members can view+comment team shares; admins can edit.
            let perm = if role_rank(&role) >= 3 {
                "edit"
            } else {
                "comment"
            };
            best = Some(perm.to_string());
            for grant in grants.iter().filter(|g| s(g, "shareId") == share.id) {
                let applies = s(grant, "granteeAccountId") == account_id.to_string()
                    || s(grant, "granteeRole") == role;
                if applies && rank(s(grant, "permission")) > rank(best.as_deref().unwrap_or("")) {
                    best = Some(s(grant, "permission").to_string());
                }
            }
            return Ok(best);
        }
    }
    if let Some(account_id) = account_id {
        for grant in grants.iter().filter(|g| s(g, "shareId") == share.id) {
            if s(grant, "granteeAccountId") == account_id.to_string()
                && rank(s(grant, "permission")) > rank(best.as_deref().unwrap_or(""))
            {
                best = Some(s(grant, "permission").to_string());
            }
        }
    }
    Ok(best)
}

async fn audit(state: &AppState, actor: Option<Uuid>, action: &str, target: &str, meta: Value) {
    let id = new_id();
    let record = json!({
        "id": id, "actorId": actor.map(|a| a.to_string()), "action": action,
        "target": target, "meta": meta, "createdAt": now(),
    });
    let _ = state.store.p4_put("audit_logs", &id, record).await;
}

async fn record_usage(
    state: &AppState,
    owner_id: Uuid,
    team_id: Option<String>,
    api_key_id: Option<String>,
    kind: &str,
    bytes: usize,
    credits: i64,
) {
    let id = new_id();
    let record = json!({
        "id": id, "ownerId": owner_id.to_string(), "teamId": team_id,
        "apiKeyId": api_key_id, "kind": kind, "bytes": bytes,
        "credits": credits, "createdAt": now(),
    });
    let _ = state.store.p4_put("usage_records", &id, record).await;
}

fn month_start() -> DateTime<Utc> {
    let n = now();
    n.format("%Y-%m-01T00:00:00Z")
        .to_string()
        .parse()
        .unwrap_or(n)
}

async fn credits_used(state: &AppState, owner_id: Uuid, team_id: Option<&str>) -> ApiResult<i64> {
    let since = month_start();
    let records = state.store.p4_list("usage_records").await?;
    Ok(records
        .iter()
        .filter(|r| {
            let in_scope = match team_id {
                Some(team) => s(r, "teamId") == team,
                None => s(r, "ownerId") == owner_id.to_string(),
            };
            let created: Option<DateTime<Utc>> = s(r, "createdAt").parse().ok();
            in_scope && created.map(|c| c >= since).unwrap_or(false)
        })
        .map(|r| r.get("credits").and_then(Value::as_i64).unwrap_or(0))
        .sum())
}

async fn credit_limit(state: &AppState, owner_id: Uuid) -> ApiResult<i64> {
    if let Some(limit) = state
        .store
        .p4_get("account_limits", &owner_id.to_string())
        .await?
    {
        if let Some(v) = limit.get("apiMonthlyCredits").and_then(Value::as_i64) {
            return Ok(v);
        }
    }
    let plan = plan_of(state, owner_id).await?;
    Ok(state.config.api_monthly_credits(&plan))
}

// ---- teams (53) -----------------------------------------------------------

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TeamRequest {
    name: String,
}

fn team_json(team: &Value, role: Option<&str>) -> Value {
    json!({
        "id": s(team, "id"), "name": s(team, "name"),
        "ownerId": s(team, "ownerId"), "myRole": role,
        "createdAt": team.get("createdAt"), "updatedAt": team.get("updatedAt"),
    })
}

async fn create_team(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    AppJson(body): AppJson<TeamRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    require_verified(&auth.account)?;
    let name = validate_optional_text(&Some(body.name), "name", 120)?
        .ok_or_else(|| ApiError::validation("name is required."))?;
    let id = new_id();
    let team = json!({
        "id": id, "name": name, "ownerId": auth.account.id.to_string(),
        "createdAt": now(), "updatedAt": now(),
    });
    state.store.p4_put("teams", &id, team.clone()).await?;
    let member_id = format!("{id}:{}", auth.account.id);
    state
        .store
        .p4_put(
            "team_members",
            &member_id,
            json!({
                "id": member_id, "teamId": id, "accountId": auth.account.id.to_string(),
                "email": auth.account.email, "role": "owner", "createdAt": now(),
            }),
        )
        .await?;
    audit(
        &state,
        Some(auth.account.id),
        "team.created",
        &id,
        json!({}),
    )
    .await;
    emit_webhooks(&state, Some(&id), "team.created", json!({"teamId": id})).await;
    Ok(json_response(
        StatusCode::CREATED,
        json!({ "team": team_json(&team, Some("owner")) }),
        &[],
    ))
}

async fn list_teams(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let members = state.store.p4_list("team_members").await?;
    let mut teams = Vec::new();
    for member in members
        .iter()
        .filter(|m| s(m, "accountId") == auth.account.id.to_string())
    {
        if let Some(team) = state.store.p4_get("teams", s(member, "teamId")).await? {
            teams.push(team_json(&team, Some(s(member, "role"))));
        }
    }
    Ok(json_response(
        StatusCode::OK,
        json!({ "teams": teams }),
        &[],
    ))
}

async fn get_team(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let role = require_team_role(&state, &id, auth.account.id, "viewer").await?;
    let team = state.store.p4_get("teams", &id).await?.unwrap();
    Ok(json_response(
        StatusCode::OK,
        json!({ "team": team_json(&team, Some(&role)) }),
        &[],
    ))
}

async fn patch_team(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
    AppJson(body): AppJson<TeamRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let role = require_team_role(&state, &id, auth.account.id, "admin").await?;
    let name = validate_optional_text(&Some(body.name), "name", 120)?
        .ok_or_else(|| ApiError::validation("name is required."))?;
    let mut team = state.store.p4_get("teams", &id).await?.unwrap();
    team["name"] = json!(name);
    team["updatedAt"] = json!(now());
    state.store.p4_put("teams", &id, team.clone()).await?;
    audit(
        &state,
        Some(auth.account.id),
        "team.updated",
        &id,
        json!({}),
    )
    .await;
    Ok(json_response(
        StatusCode::OK,
        json!({ "team": team_json(&team, Some(&role)) }),
        &[],
    ))
}

async fn list_members(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    require_team_role(&state, &id, auth.account.id, "viewer").await?;
    let members: Vec<Value> = state
        .store
        .p4_list("team_members")
        .await?
        .into_iter()
        .filter(|m| s(m, "teamId") == id)
        .map(|m| {
            json!({
                "accountId": s(&m, "accountId"), "email": s(&m, "email"),
                "role": s(&m, "role"), "createdAt": m.get("createdAt"),
            })
        })
        .collect();
    let invitations: Vec<Value> = state
        .store
        .p4_list("team_invitations")
        .await?
        .into_iter()
        .filter(|i| s(i, "teamId") == id && s(i, "status") == "pending")
        .map(|i| {
            json!({
                "id": s(&i, "id"), "email": s(&i, "email"), "role": s(&i, "role"),
                "expiresAt": i.get("expiresAt"), "status": s(&i, "status"),
            })
        })
        .collect();
    Ok(json_response(
        StatusCode::OK,
        json!({ "members": members, "invitations": invitations }),
        &[],
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct InviteRequest {
    email: String,
    role: Option<String>,
}

async fn invite_member(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
    AppJson(body): AppJson<InviteRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    require_team_role(&state, &id, auth.account.id, "admin").await?;
    let email = validate_email(&body.email)?;
    let role = body.role.unwrap_or_else(|| "member".to_string());
    if !valid_role(&role, false) {
        return Err(ApiError::validation(
            "role must be viewer, member or admin.",
        ));
    }
    let members = state.store.p4_list("team_members").await?;
    if members
        .iter()
        .any(|m| s(m, "teamId") == id && s(m, "email") == email)
    {
        return Err(ApiError::conflict(
            "already_member",
            "This email is already a team member.",
        ));
    }
    state
        .limiter
        .check(&format!("team-invite:{}", auth.account.id), 30, 3600)?;
    let token = random_token();
    let invite_id = new_id();
    let invitation = json!({
        "id": invite_id, "teamId": id, "email": email, "role": role,
        "tokenHash": hash_token(&token), "status": "pending",
        "invitedBy": auth.account.id.to_string(),
        "expiresAt": now() + Duration::days(7), "createdAt": now(),
    });
    state
        .store
        .p4_put("team_invitations", &invite_id, invitation)
        .await?;
    state
        .mailer
        .send_token("team_invitation", &email, &token)
        .await?;
    audit(
        &state,
        Some(auth.account.id),
        "team.invited",
        &id,
        json!({ "role": role }),
    )
    .await;
    let mut payload = json!({
        "invitation": { "id": invite_id, "email": email, "role": role, "status": "pending" }
    });
    if state.config.app_env.is_development() {
        payload["inviteToken"] = json!(token);
    }
    Ok(json_response(StatusCode::CREATED, payload, &[]))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AcceptInviteRequest {
    token: String,
}

async fn accept_invitation(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    AppJson(body): AppJson<AcceptInviteRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    require_verified(&auth.account)?;
    let hash = hash_token(body.token.trim());
    let invitations = state.store.p4_list("team_invitations").await?;
    let mut invitation = invitations
        .into_iter()
        .find(|i| constant_time_eq(s(i, "tokenHash"), &hash))
        .ok_or_else(|| ApiError::not_found("invitation_not_found", "Invitation does not exist."))?;
    if s(&invitation, "status") != "pending" {
        return Err(ApiError::gone(
            "invitation_used",
            "Invitation was already used or revoked.",
        ));
    }
    let expires: DateTime<Utc> = s(&invitation, "expiresAt").parse().unwrap_or(now());
    if expires <= now() {
        return Err(ApiError::gone(
            "invitation_expired",
            "Invitation has expired.",
        ));
    }
    if s(&invitation, "email") != auth.account.email {
        return Err(ApiError::forbidden());
    }
    let team_id = s(&invitation, "teamId").to_string();
    let role = s(&invitation, "role").to_string();
    let member_id = format!("{team_id}:{}", auth.account.id);
    state
        .store
        .p4_put(
            "team_members",
            &member_id,
            json!({
                "id": member_id, "teamId": team_id, "accountId": auth.account.id.to_string(),
                "email": auth.account.email, "role": role, "createdAt": now(),
            }),
        )
        .await?;
    invitation["status"] = json!("accepted");
    let invite_id = s(&invitation, "id").to_string();
    state
        .store
        .p4_put("team_invitations", &invite_id, invitation)
        .await?;
    audit(
        &state,
        Some(auth.account.id),
        "team.invitation_accepted",
        &team_id,
        json!({}),
    )
    .await;
    Ok(json_response(
        StatusCode::OK,
        json!({ "teamId": team_id, "role": role }),
        &[],
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MemberRoleRequest {
    role: String,
}

async fn patch_member(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path((id, account_id)): Path<(String, String)>,
    AppJson(body): AppJson<MemberRoleRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let my_role = require_team_role(&state, &id, auth.account.id, "admin").await?;
    if !valid_role(&body.role, true) {
        return Err(ApiError::validation("Invalid role."));
    }
    if body.role == "owner" && my_role != "owner" {
        return Err(ApiError::forbidden());
    }
    let target_id: Uuid = account_id
        .parse()
        .map_err(|_| ApiError::validation("accountId must be a UUID."))?;
    let mut member = membership(&state, &id, target_id)
        .await?
        .ok_or_else(|| ApiError::not_found("member_not_found", "Member does not exist."))?;
    if s(&member, "role") == "owner" && my_role != "owner" {
        return Err(ApiError::forbidden());
    }
    if s(&member, "role") == "owner" && body.role != "owner" {
        let owners = state
            .store
            .p4_list("team_members")
            .await?
            .iter()
            .filter(|m| s(m, "teamId") == id && s(m, "role") == "owner")
            .count();
        if owners <= 1 {
            return Err(ApiError::conflict(
                "last_owner",
                "A team must keep at least one owner.",
            ));
        }
    }
    member["role"] = json!(body.role);
    let member_id = s(&member, "id").to_string();
    state
        .store
        .p4_put("team_members", &member_id, member.clone())
        .await?;
    audit(
        &state,
        Some(auth.account.id),
        "team.member_role_changed",
        &id,
        json!({ "accountId": account_id, "role": body.role }),
    )
    .await;
    Ok(json_response(
        StatusCode::OK,
        json!({ "member": { "accountId": account_id, "role": body.role } }),
        &[],
    ))
}

async fn delete_member(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path((id, account_id)): Path<(String, String)>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let my_role = require_team_role(&state, &id, auth.account.id, "admin").await?;
    let target_id: Uuid = account_id
        .parse()
        .map_err(|_| ApiError::validation("accountId must be a UUID."))?;
    let member = membership(&state, &id, target_id)
        .await?
        .ok_or_else(|| ApiError::not_found("member_not_found", "Member does not exist."))?;
    if s(&member, "role") == "owner" {
        if my_role != "owner" {
            return Err(ApiError::forbidden());
        }
        let owners = state
            .store
            .p4_list("team_members")
            .await?
            .iter()
            .filter(|m| s(m, "teamId") == id && s(m, "role") == "owner")
            .count();
        if owners <= 1 {
            return Err(ApiError::conflict(
                "last_owner",
                "A team must keep at least one owner.",
            ));
        }
    }
    state
        .store
        .p4_delete("team_members", s(&member, "id"))
        .await?;
    audit(
        &state,
        Some(auth.account.id),
        "team.member_removed",
        &id,
        json!({ "accountId": account_id }),
    )
    .await;
    Ok(json_response(
        StatusCode::OK,
        json!({ "status": "ok", "deleted": true }),
        &[],
    ))
}

// ---- team share grants (54) ----------------------------------------------

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GrantRequest {
    share_id: String,
    permission: String,
    grantee_account_id: Option<String>,
    grantee_role: Option<String>,
}

async fn create_grant(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
    AppJson(body): AppJson<GrantRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let role = require_team_role(&state, &id, auth.account.id, "member").await?;
    if !matches!(body.permission.as_str(), "view" | "comment" | "edit") {
        return Err(ApiError::validation(
            "permission must be view, comment or edit.",
        ));
    }
    if body.grantee_account_id.is_none() && body.grantee_role.is_none() {
        return Err(ApiError::validation(
            "granteeAccountId or granteeRole is required.",
        ));
    }
    if let Some(grantee_role) = &body.grantee_role {
        if !valid_role(grantee_role, true) {
            return Err(ApiError::validation("Invalid granteeRole."));
        }
    }
    let mut share = state
        .store
        .get_share(&body.share_id)
        .await?
        .ok_or_else(|| ApiError::not_found("share_not_found", "Share does not exist."))?;
    let is_owner = share.owner_id == auth.account.id;
    if !is_owner && role_rank(&role) < 3 {
        return Err(ApiError::forbidden());
    }
    let team_uuid: Uuid = id
        .parse()
        .map_err(|_| ApiError::validation("teamId must be a UUID."))?;
    if share.workspace_id.is_none() {
        share.workspace_id = Some(team_uuid);
        share.visibility = "team".to_string();
        share.updated_at = now();
        state.store.update_share(share).await?;
    } else if share.workspace_id != Some(team_uuid) {
        return Err(ApiError::conflict(
            "share_other_team",
            "Share already belongs to another team.",
        ));
    }
    let grant_id = new_id();
    let grant = json!({
        "id": grant_id, "teamId": id, "shareId": body.share_id,
        "permission": body.permission,
        "granteeAccountId": body.grantee_account_id,
        "granteeRole": body.grantee_role,
        "grantedBy": auth.account.id.to_string(), "createdAt": now(),
    });
    state
        .store
        .p4_put("share_grants", &grant_id, grant.clone())
        .await?;
    audit(
        &state,
        Some(auth.account.id),
        "share.grant_created",
        &body.share_id,
        json!({ "teamId": id, "permission": body.permission }),
    )
    .await;
    emit_webhooks(
        &state,
        Some(&id),
        "share.grant_created",
        json!({"teamId": id, "shareId": body.share_id}),
    )
    .await;
    Ok(json_response(
        StatusCode::CREATED,
        json!({ "grant": grant }),
        &[],
    ))
}

async fn list_grants(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    require_team_role(&state, &id, auth.account.id, "viewer").await?;
    let grants: Vec<Value> = state
        .store
        .p4_list("share_grants")
        .await?
        .into_iter()
        .filter(|g| s(g, "teamId") == id)
        .collect();
    Ok(json_response(
        StatusCode::OK,
        json!({ "grants": grants }),
        &[],
    ))
}

async fn delete_grant(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path((id, grant_id)): Path<(String, String)>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let role = require_team_role(&state, &id, auth.account.id, "member").await?;
    let grant = state
        .store
        .p4_get("share_grants", &grant_id)
        .await?
        .filter(|g| s(g, "teamId") == id)
        .ok_or_else(|| ApiError::not_found("grant_not_found", "Grant does not exist."))?;
    let share = state.store.get_share(s(&grant, "shareId")).await?;
    let is_share_owner = share
        .map(|sh| sh.owner_id == auth.account.id)
        .unwrap_or(false);
    if !is_share_owner
        && role_rank(&role) < 3
        && s(&grant, "grantedBy") != auth.account.id.to_string()
    {
        return Err(ApiError::forbidden());
    }
    state.store.p4_delete("share_grants", &grant_id).await?;
    audit(
        &state,
        Some(auth.account.id),
        "share.grant_revoked",
        s(&grant, "shareId"),
        json!({ "teamId": id }),
    )
    .await;
    Ok(json_response(
        StatusCode::OK,
        json!({ "status": "ok", "deleted": true }),
        &[],
    ))
}

async fn team_shares(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    require_team_role(&state, &id, auth.account.id, "viewer").await?;
    let team_uuid: Uuid = id.parse().unwrap_or_default();
    let shares: Vec<Value> = state
        .store
        .list_all_shares()
        .await?
        .iter()
        .filter(|sh| sh.workspace_id == Some(team_uuid))
        .map(share_metadata_json)
        .collect();
    Ok(json_response(
        StatusCode::OK,
        json!({ "shares": shares }),
        &[],
    ))
}

// ---- shared comparison profiles (63) -------------------------------------

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProfileRequest {
    name: String,
    settings: Value,
    version: Option<i64>,
}

fn validate_profile_settings(settings: &Value) -> ApiResult<()> {
    let obj = settings
        .as_object()
        .ok_or_else(|| ApiError::validation("settings must be an object."))?;
    let allowed = [
        "ignoreWhitespace",
        "ignoreCase",
        "ignoreDiacritics",
        "ignoreBlankLines",
        "ignoreLineEndings",
        "wordDiff",
        "contextLines",
        "customIgnorePatterns",
    ];
    for (key, value) in obj {
        if !allowed.contains(&key.as_str()) {
            return Err(ApiError::validation(format!(
                "Unknown profile setting: {key}"
            )));
        }
        match key.as_str() {
            "contextLines" => {
                let v = value.as_i64().unwrap_or(-1);
                if !(0..=50).contains(&v) {
                    return Err(ApiError::validation(
                        "contextLines must be between 0 and 50.",
                    ));
                }
            }
            "customIgnorePatterns" => {
                let arr = value.as_array().ok_or_else(|| {
                    ApiError::validation("customIgnorePatterns must be an array.")
                })?;
                if arr.len() > 50
                    || arr
                        .iter()
                        .any(|p| p.as_str().map(|t| t.len() > 500).unwrap_or(true))
                {
                    return Err(ApiError::validation(
                        "customIgnorePatterns: at most 50 patterns of 500 chars.",
                    ));
                }
            }
            _ => {
                if !value.is_boolean() {
                    return Err(ApiError::validation(format!("{key} must be boolean.")));
                }
            }
        }
    }
    Ok(())
}

async fn create_profile(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
    AppJson(body): AppJson<ProfileRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    require_team_role(&state, &id, auth.account.id, "member").await?;
    let name = validate_optional_text(&Some(body.name), "name", 120)?
        .ok_or_else(|| ApiError::validation("name is required."))?;
    validate_profile_settings(&body.settings)?;
    let profile_id = new_id();
    let profile = json!({
        "id": profile_id, "teamId": id, "name": name, "settings": body.settings,
        "version": 1, "createdBy": auth.account.id.to_string(),
        "createdAt": now(), "updatedAt": now(),
    });
    state
        .store
        .p4_put("comparison_profiles", &profile_id, profile.clone())
        .await?;
    Ok(json_response(
        StatusCode::CREATED,
        json!({ "profile": profile }),
        &[],
    ))
}

async fn list_profiles(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    require_team_role(&state, &id, auth.account.id, "viewer").await?;
    let profiles: Vec<Value> = state
        .store
        .p4_list("comparison_profiles")
        .await?
        .into_iter()
        .filter(|p| s(p, "teamId") == id)
        .collect();
    Ok(json_response(
        StatusCode::OK,
        json!({ "profiles": profiles }),
        &[],
    ))
}

async fn patch_profile(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path((id, profile_id)): Path<(String, String)>,
    AppJson(body): AppJson<ProfileRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let role = require_team_role(&state, &id, auth.account.id, "member").await?;
    let mut profile = state
        .store
        .p4_get("comparison_profiles", &profile_id)
        .await?
        .filter(|p| s(p, "teamId") == id)
        .ok_or_else(|| ApiError::not_found("profile_not_found", "Profile does not exist."))?;
    if s(&profile, "createdBy") != auth.account.id.to_string() && role_rank(&role) < 3 {
        return Err(ApiError::forbidden());
    }
    let current = profile.get("version").and_then(Value::as_i64).unwrap_or(1);
    if body.version != Some(current) {
        return Err(ApiError::conflict(
            "version_conflict",
            "Profile was changed by another member. Reload and retry.",
        ));
    }
    validate_profile_settings(&body.settings)?;
    profile["name"] = json!(validate_optional_text(&Some(body.name), "name", 120)?
        .ok_or_else(|| ApiError::validation("name is required."))?);
    profile["settings"] = body.settings;
    profile["version"] = json!(current + 1);
    profile["updatedAt"] = json!(now());
    state
        .store
        .p4_put("comparison_profiles", &profile_id, profile.clone())
        .await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "profile": profile }),
        &[],
    ))
}

async fn delete_profile(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path((id, profile_id)): Path<(String, String)>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let role = require_team_role(&state, &id, auth.account.id, "member").await?;
    let profile = state
        .store
        .p4_get("comparison_profiles", &profile_id)
        .await?
        .filter(|p| s(p, "teamId") == id)
        .ok_or_else(|| ApiError::not_found("profile_not_found", "Profile does not exist."))?;
    if s(&profile, "createdBy") != auth.account.id.to_string() && role_rank(&role) < 3 {
        return Err(ApiError::forbidden());
    }
    state
        .store
        .p4_delete("comparison_profiles", &profile_id)
        .await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "status": "ok", "deleted": true }),
        &[],
    ))
}

// ---- usage report (64) -----------------------------------------------------

async fn team_usage(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    require_team_role(&state, &id, auth.account.id, "viewer").await?;
    let since = month_start();
    let records: Vec<Value> = state
        .store
        .p4_list("usage_records")
        .await?
        .into_iter()
        .filter(|r| {
            s(r, "teamId") == id
                && s(r, "createdAt")
                    .parse::<DateTime<Utc>>()
                    .map(|c| c >= since)
                    .unwrap_or(false)
        })
        .collect();
    let mut by_member: BTreeMap<String, i64> = BTreeMap::new();
    let mut by_key: BTreeMap<String, i64> = BTreeMap::new();
    let mut by_kind: BTreeMap<String, i64> = BTreeMap::new();
    let mut total = 0i64;
    for record in &records {
        let credits = record.get("credits").and_then(Value::as_i64).unwrap_or(0);
        total += credits;
        *by_member
            .entry(s(record, "ownerId").to_string())
            .or_default() += credits;
        if !s(record, "apiKeyId").is_empty() {
            *by_key.entry(s(record, "apiKeyId").to_string()).or_default() += credits;
        }
        *by_kind.entry(s(record, "kind").to_string()).or_default() += credits;
    }
    let team = state.store.p4_get("teams", &id).await?.unwrap();
    let owner_id: Uuid = s(&team, "ownerId").parse().unwrap_or_default();
    let quota = credit_limit(&state, owner_id).await?;
    let mut warnings = Vec::new();
    if quota > 0 && total * 100 >= quota * 80 {
        warnings.push(json!({
            "code": "quota_warning",
            "message": "Team API usage is at or above 80% of the monthly quota (assumption, undecided).",
            "usedCredits": total, "quotaCredits": quota,
        }));
        emit_webhooks(
            &state,
            Some(&id),
            "quota.warning",
            json!({"teamId": id, "usedCredits": total, "quotaCredits": quota}),
        )
        .await;
    }
    Ok(json_response(
        StatusCode::OK,
        json!({
            "periodStart": since, "totals": { "credits": total, "records": records.len() },
            "byMember": by_member, "byApiKey": by_key, "byKind": by_kind,
            "quota": { "monthlyCredits": quota, "usedCredits": total,
                       "remainingCredits": (quota - total).max(0) },
            "warnings": warnings,
        }),
        &[],
    ))
}

// ---- API keys + public diff API (55/56) -----------------------------------

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ApiKeyRequest {
    name: String,
    scopes: Option<Vec<String>>,
    team_id: Option<String>,
}

fn api_key_json(key: &Value) -> Value {
    json!({
        "id": s(key, "id"), "name": s(key, "name"), "prefix": s(key, "prefix"),
        "scopes": key.get("scopes"), "teamId": key.get("teamId"),
        "ownerId": s(key, "ownerId"), "revoked": key.get("revokedAt").map(|v| !v.is_null()).unwrap_or(false),
        "lastUsedAt": key.get("lastUsedAt"), "createdAt": key.get("createdAt"),
    })
}

async fn create_api_key(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    AppJson(body): AppJson<ApiKeyRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    require_verified(&auth.account)?;
    let name = validate_optional_text(&Some(body.name), "name", 120)?
        .ok_or_else(|| ApiError::validation("name is required."))?;
    let scopes = body
        .scopes
        .unwrap_or_else(|| vec!["diff:text".to_string(), "diff:json".to_string()]);
    let allowed = ["diff:text", "diff:json", "diff:file", "url:fetch"];
    if scopes.is_empty() || scopes.iter().any(|sc| !allowed.contains(&sc.as_str())) {
        return Err(ApiError::validation(
            "scopes must be a non-empty subset of diff:text, diff:json, diff:file, url:fetch.",
        ));
    }
    if let Some(team_id) = &body.team_id {
        require_team_role(&state, team_id, auth.account.id, "admin").await?;
    }
    let secret = format!("dvk_{}", random_token());
    let prefix: String = secret.chars().take(12).collect();
    let id = new_id();
    let key = json!({
        "id": id, "name": name, "prefix": prefix, "keyHash": hash_token(&secret),
        "scopes": scopes, "teamId": body.team_id,
        "ownerId": auth.account.id.to_string(),
        "revokedAt": Value::Null, "lastUsedAt": Value::Null, "createdAt": now(),
    });
    state.store.p4_put("api_keys", &id, key.clone()).await?;
    audit(
        &state,
        Some(auth.account.id),
        "api_key.created",
        &id,
        json!({ "prefix": prefix }),
    )
    .await;
    Ok(json_response(
        StatusCode::CREATED,
        json!({ "apiKey": api_key_json(&key), "secret": secret,
                "note": "Shown once. Store it now; only its hash is kept." }),
        &[],
    ))
}

async fn list_api_keys(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let keys: Vec<Value> = state
        .store
        .p4_list("api_keys")
        .await?
        .into_iter()
        .filter(|k| s(k, "ownerId") == auth.account.id.to_string())
        .map(|k| api_key_json(&k))
        .collect();
    Ok(json_response(
        StatusCode::OK,
        json!({ "apiKeys": keys }),
        &[],
    ))
}

async fn delete_api_key(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let mut key = state
        .store
        .p4_get("api_keys", &id)
        .await?
        .ok_or_else(|| ApiError::not_found("api_key_not_found", "API key does not exist."))?;
    let owner = s(&key, "ownerId") == auth.account.id.to_string();
    let team_admin = match key.get("teamId").and_then(Value::as_str) {
        Some(team_id) => team_role(&state, team_id, auth.account.id)
            .await?
            .map(|r| role_rank(&r) >= 3)
            .unwrap_or(false),
        None => false,
    };
    if !owner && !team_admin {
        return Err(ApiError::forbidden());
    }
    key["revokedAt"] = json!(now());
    state.store.p4_put("api_keys", &id, key).await?;
    audit(
        &state,
        Some(auth.account.id),
        "api_key.revoked",
        &id,
        json!({}),
    )
    .await;
    Ok(json_response(
        StatusCode::OK,
        json!({ "status": "ok", "revoked": true }),
        &[],
    ))
}

struct ApiKeyContext {
    key: Value,
    owner_id: Uuid,
    team_id: Option<String>,
}

async fn authenticate_api_key(
    state: &AppState,
    headers: &HeaderMap,
    required_scope: &str,
) -> ApiResult<ApiKeyContext> {
    let presented = headers
        .get("x-api-key")
        .and_then(|v| v.to_str().ok())
        .map(|v| v.trim().to_string())
        .or_else(|| {
            headers
                .get(axum::http::header::AUTHORIZATION)
                .and_then(|v| v.to_str().ok())
                .and_then(|v| v.strip_prefix("Bearer "))
                .map(|v| v.trim().to_string())
                .filter(|v| v.starts_with("dvk_"))
        })
        .ok_or_else(|| {
            ApiError::new(
                StatusCode::UNAUTHORIZED,
                "api_key_required",
                "Provide an API key in X-Api-Key.",
            )
        })?;
    let hash = hash_token(&presented);
    let keys = state.store.p4_list("api_keys").await?;
    let mut key = keys
        .into_iter()
        .find(|k| constant_time_eq(s(k, "keyHash"), &hash))
        .ok_or_else(|| {
            ApiError::new(
                StatusCode::UNAUTHORIZED,
                "api_key_invalid",
                "API key is invalid.",
            )
        })?;
    if key.get("revokedAt").map(|v| !v.is_null()).unwrap_or(false) {
        return Err(ApiError::new(
            StatusCode::UNAUTHORIZED,
            "api_key_revoked",
            "API key was revoked.",
        ));
    }
    let scopes: Vec<String> = key
        .get("scopes")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default();
    if !scopes.iter().any(|sc| sc == required_scope) {
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "api_key_scope_missing",
            format!("API key lacks scope {required_scope}."),
        ));
    }
    let owner_id: Uuid = s(&key, "ownerId").parse().unwrap_or_default();
    let account = state
        .store
        .get_account_by_id(owner_id)
        .await?
        .ok_or_else(ApiError::unauthenticated)?;
    if account.status != "active" {
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "account_disabled",
            "This account has been disabled.",
        ));
    }
    state.limiter.check(
        &format!("api:{}", s(&key, "id")),
        state.config.api_rate_limit,
        state.config.api_rate_window_secs,
    )?;
    key["lastUsedAt"] = json!(now());
    let key_id = s(&key, "id").to_string();
    let _ = state.store.p4_put("api_keys", &key_id, key.clone()).await;
    Ok(ApiKeyContext {
        team_id: key
            .get("teamId")
            .and_then(Value::as_str)
            .map(str::to_string),
        key,
        owner_id,
    })
}

async fn charge_quota(
    state: &AppState,
    ctx: &ApiKeyContext,
    kind: &str,
    bytes: usize,
    multiplier: i64,
) -> ApiResult<i64> {
    let credits = (((bytes as i64) + 1023) / 1024).max(1) * multiplier;
    let used = credits_used(state, ctx.owner_id, ctx.team_id.as_deref()).await?;
    let limit = credit_limit(state, ctx.owner_id).await?;
    if used + credits > limit {
        return Err(ApiError::quota(format!(
            "Monthly API credit quota exceeded ({used}/{limit}, assumption undecided)."
        )));
    }
    record_usage(
        state,
        ctx.owner_id,
        ctx.team_id.clone(),
        Some(s(&ctx.key, "id").to_string()),
        kind,
        bytes,
        credits,
    )
    .await;
    if limit > 0 && (used + credits) * 100 >= limit * 80 && used * 100 < limit * 80 {
        emit_webhooks(
            state,
            ctx.team_id.as_deref(),
            "quota.warning",
            json!({"usedCredits": used + credits, "quotaCredits": limit}),
        )
        .await;
    }
    Ok(credits)
}

// ---- server diff engine (API only) ----------------------------------------

fn normalize_line(line: &str, ignore_ws: bool, ignore_case: bool) -> String {
    let mut out = line.trim_end_matches(['\r', '\n']).to_string();
    if ignore_ws {
        out = out.split_whitespace().collect::<Vec<_>>().join(" ");
    }
    if ignore_case {
        out = out.to_lowercase();
    }
    out
}

/// Line diff via LCS dynamic programming with common prefix/suffix trim.
/// Inputs are size-capped by the caller; the DP table is bounded by
/// trimming and a hard line cap that falls back to a coarse replace hunk.
pub fn line_diff(left: &str, right: &str, ignore_ws: bool, ignore_case: bool) -> Value {
    let a: Vec<&str> = left.lines().collect();
    let b: Vec<&str> = right.lines().collect();
    let na: Vec<String> = a
        .iter()
        .map(|l| normalize_line(l, ignore_ws, ignore_case))
        .collect();
    let nb: Vec<String> = b
        .iter()
        .map(|l| normalize_line(l, ignore_ws, ignore_case))
        .collect();
    let mut start = 0;
    while start < na.len() && start < nb.len() && na[start] == nb[start] {
        start += 1;
    }
    let mut end_a = na.len();
    let mut end_b = nb.len();
    while end_a > start && end_b > start && na[end_a - 1] == nb[end_b - 1] {
        end_a -= 1;
        end_b -= 1;
    }
    let mut ops: Vec<Value> = Vec::new();
    let mut added = 0i64;
    let mut removed = 0i64;
    let mut unchanged = 0i64;
    for (i, line) in a.iter().enumerate().take(start) {
        ops.push(json!({"type":"equal","leftLine":i+1,"rightLine":i+1,"text":line}));
        unchanged += 1;
    }
    let ma = &na[start..end_a];
    let mb = &nb[start..end_b];
    if ma.len() > 2000 || mb.len() > 2000 {
        for (i, line) in a[start..end_a].iter().enumerate() {
            ops.push(json!({"type":"remove","leftLine":start+i+1,"text":line}));
            removed += 1;
        }
        for (j, line) in b[start..end_b].iter().enumerate() {
            ops.push(json!({"type":"add","rightLine":start+j+1,"text":line}));
            added += 1;
        }
    } else {
        let (n, m) = (ma.len(), mb.len());
        let mut dp = vec![vec![0u32; m + 1]; n + 1];
        for i in (0..n).rev() {
            for j in (0..m).rev() {
                dp[i][j] = if ma[i] == mb[j] {
                    dp[i + 1][j + 1] + 1
                } else {
                    dp[i + 1][j].max(dp[i][j + 1])
                };
            }
        }
        let (mut i, mut j) = (0, 0);
        while i < n && j < m {
            if ma[i] == mb[j] {
                ops.push(json!({"type":"equal","leftLine":start+i+1,"rightLine":start+j+1,"text":a[start+i]}));
                unchanged += 1;
                i += 1;
                j += 1;
            } else if dp[i + 1][j] >= dp[i][j + 1] {
                ops.push(json!({"type":"remove","leftLine":start+i+1,"text":a[start+i]}));
                removed += 1;
                i += 1;
            } else {
                ops.push(json!({"type":"add","rightLine":start+j+1,"text":b[start+j]}));
                added += 1;
                j += 1;
            }
        }
        while i < n {
            ops.push(json!({"type":"remove","leftLine":start+i+1,"text":a[start+i]}));
            removed += 1;
            i += 1;
        }
        while j < m {
            ops.push(json!({"type":"add","rightLine":start+j+1,"text":b[start+j]}));
            added += 1;
            j += 1;
        }
    }
    for k in 0..(na.len() - end_a) {
        ops.push(
            json!({"type":"equal","leftLine":end_a+k+1,"rightLine":end_b+k+1,"text":a[end_a+k]}),
        );
        unchanged += 1;
    }
    json!({
        "identical": added == 0 && removed == 0,
        "stats": { "added": added, "removed": removed, "unchanged": unchanged,
                   "leftLines": a.len(), "rightLines": b.len() },
        "ops": ops,
    })
}

fn flatten_json(value: &Value, path: &str, out: &mut BTreeMap<String, Value>) {
    match value {
        Value::Object(map) => {
            if map.is_empty() {
                out.insert(path.to_string(), value.clone());
            }
            for (key, child) in map {
                flatten_json(child, &format!("{path}.{key}"), out);
            }
        }
        Value::Array(items) => {
            if items.is_empty() {
                out.insert(path.to_string(), value.clone());
            }
            for (index, child) in items.iter().enumerate() {
                flatten_json(child, &format!("{path}[{index}]"), out);
            }
        }
        _ => {
            out.insert(path.to_string(), value.clone());
        }
    }
}

pub fn json_diff(left: &Value, right: &Value) -> Value {
    let mut a = BTreeMap::new();
    let mut b = BTreeMap::new();
    flatten_json(left, "$", &mut a);
    flatten_json(right, "$", &mut b);
    let mut changes = Vec::new();
    for (path, value) in &a {
        match b.get(path) {
            None => changes.push(json!({"type":"remove","path":path,"left":value})),
            Some(other) if other != value => {
                changes.push(json!({"type":"change","path":path,"left":value,"right":other}))
            }
            _ => {}
        }
    }
    for (path, value) in &b {
        if !a.contains_key(path) {
            changes.push(json!({"type":"add","path":path,"right":value}));
        }
    }
    json!({ "identical": changes.is_empty(), "changes": changes })
}

fn parse_csv(text: &str) -> Vec<Vec<String>> {
    let mut rows = Vec::new();
    let mut row: Vec<String> = Vec::new();
    let mut field = String::new();
    let mut quoted = false;
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if quoted {
            if c == '"' {
                if chars.peek() == Some(&'"') {
                    field.push('"');
                    chars.next();
                } else {
                    quoted = false;
                }
            } else {
                field.push(c);
            }
        } else {
            match c {
                '"' => quoted = true,
                ',' => row.push(std::mem::take(&mut field)),
                '\n' => {
                    row.push(std::mem::take(&mut field));
                    rows.push(std::mem::take(&mut row));
                }
                '\r' => {}
                _ => field.push(c),
            }
        }
    }
    if !field.is_empty() || !row.is_empty() {
        row.push(field);
        rows.push(row);
    }
    rows
}

fn csv_diff(left: &str, right: &str) -> Value {
    let a = parse_csv(left);
    let b = parse_csv(right);
    let mut changes = Vec::new();
    for r in 0..a.len().max(b.len()) {
        let ra = a.get(r);
        let rb = b.get(r);
        let cols = ra
            .map(|v| v.len())
            .unwrap_or(0)
            .max(rb.map(|v| v.len()).unwrap_or(0));
        for c in 0..cols {
            let va = ra.and_then(|v| v.get(c));
            let vb = rb.and_then(|v| v.get(c));
            if va != vb {
                changes.push(json!({
                    "row": r + 1, "column": c + 1, "left": va, "right": vb,
                }));
            }
        }
    }
    json!({
        "identical": changes.is_empty(), "changes": changes,
        "stats": { "leftRows": a.len(), "rightRows": b.len() },
    })
}

/// Minimal ZIP reader (stored + deflate) for DOCX/XLSX text extraction.
fn zip_entries(data: &[u8]) -> ApiResult<BTreeMap<String, Vec<u8>>> {
    use std::io::Read;
    let mut entries = BTreeMap::new();
    let mut pos = 0usize;
    while pos + 30 <= data.len() {
        if &data[pos..pos + 4] != b"PK\x03\x04" {
            break;
        }
        let method = u16::from_le_bytes([data[pos + 8], data[pos + 9]]);
        let compressed_size =
            u32::from_le_bytes(data[pos + 18..pos + 22].try_into().unwrap()) as usize;
        let name_len = u16::from_le_bytes(data[pos + 26..pos + 28].try_into().unwrap()) as usize;
        let extra_len = u16::from_le_bytes(data[pos + 28..pos + 30].try_into().unwrap()) as usize;
        let name_start = pos + 30;
        let data_start = name_start + name_len + extra_len;
        if data_start + compressed_size > data.len() || name_start + name_len > data.len() {
            return Err(ApiError::validation("Invalid ZIP container."));
        }
        let name = String::from_utf8_lossy(&data[name_start..name_start + name_len]).to_string();
        let compressed = &data[data_start..data_start + compressed_size];
        let content = match method {
            0 => compressed.to_vec(),
            8 => {
                let mut decoder = flate2::read::DeflateDecoder::new(compressed);
                let mut out = Vec::new();
                decoder
                    .read_to_end(&mut out)
                    .map_err(|_| ApiError::validation("Invalid deflate stream in ZIP."))?;
                if out.len() > 32 * 1024 * 1024 {
                    return Err(ApiError::payload_too_large(
                        "Decompressed entry is too large.",
                    ));
                }
                out
            }
            _ => return Err(ApiError::validation("Unsupported ZIP compression.")),
        };
        entries.insert(name, content);
        pos = data_start + compressed_size;
        // Skip optional data descriptor signature handled by central directory scan.
        if pos + 4 <= data.len() && &data[pos..pos + 4] == b"PK\x07\x08" {
            pos += 16;
        }
    }
    if entries.is_empty() {
        return Err(ApiError::validation("Invalid ZIP container."));
    }
    Ok(entries)
}

fn xml_text(xml: &str, tag: &str) -> Vec<String> {
    let mut out = Vec::new();
    let open = format!("<{tag}");
    let close = format!("</{tag}>");
    let mut rest = xml;
    while let Some(start) = rest.find(&open) {
        let after = &rest[start..];
        let Some(gt) = after.find('>') else { break };
        let body = &after[gt + 1..];
        let Some(end) = body.find(&close) else { break };
        let text = body[..end]
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&amp;", "&")
            .replace("&quot;", "\"")
            .replace("&apos;", "'");
        out.push(text);
        rest = &body[end + close.len()..];
    }
    out
}

fn extract_office_text(data: &[u8], format: &str) -> ApiResult<String> {
    let entries = zip_entries(data)?;
    match format {
        "docx" => {
            let xml = entries
                .get("word/document.xml")
                .ok_or_else(|| ApiError::validation("DOCX without word/document.xml."))?;
            let xml = String::from_utf8_lossy(xml);
            // Paragraphs: split on w:p boundaries, join runs inside.
            let mut lines = Vec::new();
            for para in xml.split("<w:p").skip(1) {
                let runs = xml_text(para, "w:t");
                if !runs.is_empty() {
                    lines.push(runs.join(""));
                }
            }
            if lines.is_empty() {
                lines = xml_text(&xml, "w:t");
            }
            Ok(lines.join("\n"))
        }
        "xlsx" => {
            let shared: Vec<String> = entries
                .get("xl/sharedStrings.xml")
                .map(|xml| {
                    let xml = String::from_utf8_lossy(xml);
                    xml.split("<si")
                        .skip(1)
                        .map(|si| xml_text(si, "t").join(""))
                        .collect()
                })
                .unwrap_or_default();
            let mut lines = Vec::new();
            for (name, content) in &entries {
                if name.starts_with("xl/worksheets/sheet") && name.ends_with(".xml") {
                    let xml = String::from_utf8_lossy(content);
                    for row in xml.split("<row").skip(1) {
                        let mut cells = Vec::new();
                        for cell in row.split("<c ").skip(1).chain(row.split("<c>").skip(1)) {
                            let is_shared = cell.contains("t=\"s\"");
                            let values = xml_text(cell, "v");
                            let inline = xml_text(cell, "t");
                            if let Some(value) = values.first() {
                                if is_shared {
                                    let index: usize = value.parse().unwrap_or(usize::MAX);
                                    cells.push(shared.get(index).cloned().unwrap_or_default());
                                } else {
                                    cells.push(value.clone());
                                }
                            } else if !inline.is_empty() {
                                cells.push(inline.join(""));
                            }
                        }
                        if !cells.is_empty() {
                            lines.push(cells.join(","));
                        }
                    }
                }
            }
            Ok(lines.join("\n"))
        }
        _ => Err(ApiError::validation("Unsupported office format.")),
    }
}

fn extract_pdf_text(data: &[u8]) -> ApiResult<String> {
    use std::io::Read;
    if !data.starts_with(b"%PDF") {
        return Err(ApiError::validation("Not a PDF file."));
    }
    let mut lines = Vec::new();
    let mut rest = data;
    while let Some(start) = find_subslice(rest, b"stream") {
        let after = &rest[start + 6..];
        let after = after
            .strip_prefix(b"\r\n")
            .or_else(|| after.strip_prefix(b"\n"))
            .unwrap_or(after);
        let Some(end) = find_subslice(after, b"endstream") else {
            break;
        };
        let raw = &after[..end];
        let mut decoder = flate2::read::ZlibDecoder::new(raw);
        let mut decoded = Vec::new();
        let content = if decoder.read_to_end(&mut decoded).is_ok() && !decoded.is_empty() {
            decoded
        } else {
            raw.to_vec()
        };
        let text = String::from_utf8_lossy(&content);
        // Extract literal strings shown with Tj / TJ operators.
        let mut chars = text.chars().peekable();
        while let Some(c) = chars.next() {
            if c == '(' {
                let mut value = String::new();
                let mut depth = 1;
                while let Some(ch) = chars.next() {
                    match ch {
                        '\\' => {
                            if let Some(next) = chars.next() {
                                value.push(next);
                            }
                        }
                        '(' => {
                            depth += 1;
                            value.push(ch);
                        }
                        ')' => {
                            depth -= 1;
                            if depth == 0 {
                                break;
                            }
                            value.push(ch);
                        }
                        _ => value.push(ch),
                    }
                }
                if !value.trim().is_empty() {
                    lines.push(value);
                }
            }
        }
        rest = &after[end + 9..];
    }
    if lines.is_empty() {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "pdf_text_not_extracted",
            "No extractable text found (scanned/encrypted PDFs need OCR, not implemented server-side).",
        ));
    }
    Ok(lines.join("\n"))
}

fn find_subslice(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    haystack
        .windows(needle.len())
        .position(|window| window == needle)
}

fn parse_ppm(data: &[u8]) -> ApiResult<(usize, usize, Vec<u8>)> {
    let text_head = String::from_utf8_lossy(&data[..data.len().min(1024)]).to_string();
    let mut tokens = text_head.split_whitespace();
    let magic = tokens.next().unwrap_or_default();
    if magic != "P6" && magic != "P5" {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "image_format_unsupported",
            "Server image diff supports PNG, JPEG, PPM/PGM (P6/P5) and raw RGBA.",
        ));
    }
    let width: usize = tokens.next().and_then(|v| v.parse().ok()).unwrap_or(0);
    let height: usize = tokens.next().and_then(|v| v.parse().ok()).unwrap_or(0);
    let maxval: usize = tokens.next().and_then(|v| v.parse().ok()).unwrap_or(0);
    if width == 0 || height == 0 || maxval != 255 || width * height > 16_000_000 {
        return Err(ApiError::validation("Invalid or too large PPM/PGM header."));
    }
    // Header ends after the maxval token plus one whitespace byte.
    let header_len = {
        let mut seen = 0;
        let mut index = 0;
        while index < data.len() && seen < 4 {
            if data[index].is_ascii_whitespace() {
                seen += 1;
                while index < data.len() && data[index].is_ascii_whitespace() {
                    index += 1;
                }
                if seen == 4 {
                    break;
                }
            } else {
                index += 1;
            }
        }
        index
    };
    let channels = if magic == "P6" { 3 } else { 1 };
    let pixels = &data[header_len.min(data.len())..];
    if pixels.len() < width * height * channels {
        return Err(ApiError::validation("Truncated PPM/PGM pixel data."));
    }
    let mut rgba = Vec::with_capacity(width * height * 4);
    for i in 0..width * height {
        if channels == 3 {
            rgba.extend_from_slice(&[pixels[i * 3], pixels[i * 3 + 1], pixels[i * 3 + 2], 255]);
        } else {
            let g = pixels[i];
            rgba.extend_from_slice(&[g, g, g, 255]);
        }
    }
    Ok((width, height, rgba))
}

/// Hard caps for server-side image decoding (#56): a small compressed file
/// must not expand into an unbounded pixel buffer (decompression bomb).
const MAX_IMAGE_PIXELS: usize = 16_000_000;
const MAX_IMAGE_DIMENSION: usize = 16_384;

fn check_image_dimensions(width: usize, height: usize) -> ApiResult<()> {
    if width == 0
        || height == 0
        || width > MAX_IMAGE_DIMENSION
        || height > MAX_IMAGE_DIMENSION
        || width
            .checked_mul(height)
            .is_none_or(|px| px > MAX_IMAGE_PIXELS)
    {
        return Err(ApiError::validation(
            "Image dimensions are invalid or exceed the server pixel limit.",
        ));
    }
    Ok(())
}

fn decode_png(data: &[u8]) -> ApiResult<(usize, usize, Vec<u8>)> {
    let mut decoder = png::Decoder::new(std::io::Cursor::new(data));
    // Bound decoder-internal allocations; the pixel cap below bounds ours.
    decoder.set_limits(png::Limits {
        bytes: 96 * 1024 * 1024,
    });
    // Normalize every PNG variant (palette, grayscale, tRNS, 16-bit) to
    // 8-bit samples with an alpha channel where the source has one.
    decoder.set_transformations(
        png::Transformations::EXPAND | png::Transformations::ALPHA | png::Transformations::STRIP_16,
    );
    let mut reader = decoder
        .read_info()
        .map_err(|_| ApiError::validation("PNG file could not be decoded."))?;
    let (width, height) = {
        let info = reader.info();
        (info.width as usize, info.height as usize)
    };
    check_image_dimensions(width, height)?;
    let buffer_size = reader
        .output_buffer_size()
        .ok_or_else(|| ApiError::validation("PNG file could not be decoded."))?;
    if buffer_size > MAX_IMAGE_PIXELS * 4 {
        return Err(ApiError::validation(
            "Image dimensions are invalid or exceed the server pixel limit.",
        ));
    }
    let mut raw = vec![0u8; buffer_size];
    let frame = reader
        .next_frame(&mut raw)
        .map_err(|_| ApiError::validation("PNG file could not be decoded."))?;
    raw.truncate(frame.buffer_size());
    let channels = match frame.color_type {
        png::ColorType::Grayscale => 1,
        png::ColorType::GrayscaleAlpha => 2,
        png::ColorType::Rgb => 3,
        png::ColorType::Rgba => 4,
        png::ColorType::Indexed => {
            return Err(ApiError::validation("PNG file could not be decoded."))
        }
    };
    if raw.len() < width * height * channels {
        return Err(ApiError::validation("Truncated PNG pixel data."));
    }
    let mut rgba = Vec::with_capacity(width * height * 4);
    for i in 0..width * height {
        let px = &raw[i * channels..(i + 1) * channels];
        let (r, g, b, a) = match channels {
            1 => (px[0], px[0], px[0], 255),
            2 => (px[0], px[0], px[0], px[1]),
            3 => (px[0], px[1], px[2], 255),
            _ => (px[0], px[1], px[2], px[3]),
        };
        rgba.extend_from_slice(&[r, g, b, a]);
    }
    Ok((width, height, rgba))
}

fn decode_jpeg(data: &[u8]) -> ApiResult<(usize, usize, Vec<u8>)> {
    use zune_jpeg::zune_core::colorspace::ColorSpace;
    use zune_jpeg::zune_core::options::DecoderOptions;
    let options = DecoderOptions::default()
        .set_max_width(MAX_IMAGE_DIMENSION)
        .set_max_height(MAX_IMAGE_DIMENSION)
        .jpeg_set_out_colorspace(ColorSpace::RGBA);
    let mut decoder = zune_jpeg::JpegDecoder::new_with_options(std::io::Cursor::new(data), options);
    // Parse headers first so dimensions are checked before any pixel
    // buffer is allocated.
    decoder
        .decode_headers()
        .map_err(|_| ApiError::validation("JPEG file could not be decoded."))?;
    let info = decoder
        .info()
        .ok_or_else(|| ApiError::validation("JPEG file could not be decoded."))?;
    let (width, height) = (info.width as usize, info.height as usize);
    check_image_dimensions(width, height)?;
    let mut rgba = vec![0u8; width * height * 4];
    decoder
        .decode_into(&mut rgba)
        .map_err(|_| ApiError::validation("JPEG file could not be decoded."))?;
    Ok((width, height, rgba))
}

/// Decode a server-diff image by magic bytes: PNG, JPEG, else PPM/PGM.
fn decode_image(data: &[u8]) -> ApiResult<(usize, usize, Vec<u8>)> {
    if data.starts_with(&[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a]) {
        decode_png(data)
    } else if data.starts_with(&[0xff, 0xd8]) {
        decode_jpeg(data)
    } else {
        parse_ppm(data)
    }
}

fn image_diff(left: &[u8], right: &[u8], raw_dims: Option<(usize, usize)>) -> ApiResult<Value> {
    let (lw, lh, lp) = match raw_dims {
        Some((w, h)) => {
            if left.len() != w * h * 4 {
                return Err(ApiError::validation(
                    "Raw RGBA size does not match width*height*4.",
                ));
            }
            (w, h, left.to_vec())
        }
        None => decode_image(left)?,
    };
    let (rw, rh, rp) = match raw_dims {
        Some((w, h)) => {
            if right.len() != w * h * 4 {
                return Err(ApiError::validation(
                    "Raw RGBA size does not match width*height*4.",
                ));
            }
            (w, h, right.to_vec())
        }
        None => decode_image(right)?,
    };
    let width = lw.max(rw);
    let height = lh.max(rh);
    let mut different = 0i64;
    let mut max_delta = 0i64;
    for y in 0..height {
        for x in 0..width {
            let get = |pixels: &[u8], w: usize, h: usize| -> [u8; 4] {
                if x < w && y < h {
                    let i = (y * w + x) * 4;
                    [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]]
                } else {
                    [0, 0, 0, 0]
                }
            };
            let a = get(&lp, lw, lh);
            let b = get(&rp, rw, rh);
            let delta = (0..4)
                .map(|c| (a[c] as i64 - b[c] as i64).abs())
                .max()
                .unwrap_or(0);
            if delta > 0 {
                different += 1;
                max_delta = max_delta.max(delta);
            }
        }
    }
    let total = (width * height) as i64;
    Ok(json!({
        "identical": different == 0,
        "stats": { "width": width, "height": height, "totalPixels": total,
                   "differentPixels": different, "maxChannelDelta": max_delta,
                   "differentRatio": if total > 0 { different as f64 / total as f64 } else { 0.0 } },
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PublicDiffRequest {
    left: Value,
    right: Value,
    format: Option<String>,
    ignore_whitespace: Option<bool>,
    ignore_case: Option<bool>,
}

async fn public_diff(
    State(state): State<AppState>,
    headers: HeaderMap,
    AppJson(body): AppJson<PublicDiffRequest>,
) -> ApiResult<Response> {
    let format = body.format.clone().unwrap_or_else(|| "text".to_string());
    let scope = match format.as_str() {
        "text" => "diff:text",
        "json" => "diff:json",
        _ => {
            return Err(ApiError::validation(
                "format must be text or json; use /diff/files for documents.",
            ))
        }
    };
    let ctx = authenticate_api_key(&state, &headers, scope).await?;
    let bytes = body.left.to_string().len() + body.right.to_string().len();
    if bytes > state.config.api_max_input_bytes {
        return Err(ApiError::payload_too_large(
            "Diff input exceeds the API size limit.",
        ));
    }
    let result = if format == "json" {
        json_diff(&body.left, &body.right)
    } else {
        let left = body
            .left
            .as_str()
            .ok_or_else(|| ApiError::validation("left must be a string for text format."))?;
        let right = body
            .right
            .as_str()
            .ok_or_else(|| ApiError::validation("right must be a string for text format."))?;
        line_diff(
            left,
            right,
            body.ignore_whitespace.unwrap_or(false),
            body.ignore_case.unwrap_or(false),
        )
    };
    let credits = charge_quota(&state, &ctx, &format!("api-diff-{format}"), bytes, 1).await?;
    emit_webhooks(
        &state,
        ctx.team_id.as_deref(),
        "api.diff_completed",
        json!({"format": format, "bytes": bytes, "credits": credits}),
    )
    .await;
    Ok(json_response(
        StatusCode::OK,
        json!({
            "format": format, "result": result, "creditsCharged": credits,
            "privacy": "Content was sent to the API by the caller, computed in memory and not stored.",
        }),
        &[],
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PublicDiffFilesRequest {
    left_base64: String,
    right_base64: String,
    format: String,
    width: Option<usize>,
    height: Option<usize>,
    ignore_whitespace: Option<bool>,
    ignore_case: Option<bool>,
}

async fn public_diff_files(
    State(state): State<AppState>,
    headers: HeaderMap,
    AppJson(body): AppJson<PublicDiffFilesRequest>,
) -> ApiResult<Response> {
    let ctx = authenticate_api_key(&state, &headers, "diff:file").await?;
    let left = decode_base64_blob(&body.left_base64, "leftBase64")?;
    let right = decode_base64_blob(&body.right_base64, "rightBase64")?;
    let bytes = left.len() + right.len();
    if bytes > state.config.api_max_input_bytes {
        return Err(ApiError::payload_too_large(
            "File diff input exceeds the API size limit.",
        ));
    }
    let format = body.format.to_ascii_lowercase();
    let result = match format.as_str() {
        "text" | "txt" | "md" => line_diff(
            &String::from_utf8_lossy(&left),
            &String::from_utf8_lossy(&right),
            body.ignore_whitespace.unwrap_or(false),
            body.ignore_case.unwrap_or(false),
        ),
        "csv" => csv_diff(
            &String::from_utf8_lossy(&left),
            &String::from_utf8_lossy(&right),
        ),
        "json" => {
            let a: Value = serde_json::from_slice(&left)
                .map_err(|_| ApiError::validation("left is not valid JSON."))?;
            let b: Value = serde_json::from_slice(&right)
                .map_err(|_| ApiError::validation("right is not valid JSON."))?;
            json_diff(&a, &b)
        }
        "docx" | "xlsx" => {
            let a = extract_office_text(&left, &format)?;
            let b = extract_office_text(&right, &format)?;
            if format == "xlsx" {
                csv_diff(&a, &b)
            } else {
                line_diff(&a, &b, body.ignore_whitespace.unwrap_or(false), body.ignore_case.unwrap_or(false))
            }
        }
        "pdf" => {
            let a = extract_pdf_text(&left)?;
            let b = extract_pdf_text(&right)?;
            line_diff(&a, &b, body.ignore_whitespace.unwrap_or(false), body.ignore_case.unwrap_or(false))
        }
        "image" | "png" | "jpg" | "jpeg" | "ppm" | "pgm" | "rgba" => {
            let dims = match (body.width, body.height) {
                (Some(w), Some(h)) => Some((w, h)),
                _ => None,
            };
            image_diff(&left, &right, dims)?
        }
        other => {
            return Err(ApiError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                "format_unsupported_server",
                format!("Format {other} is not supported by the server API yet (supported: text, csv, json, docx, xlsx, pdf text layer, png/jpeg/ppm/pgm/rgba image). Use the web client for other formats."),
            ))
        }
    };
    let credits = charge_quota(&state, &ctx, &format!("api-diff-file-{format}"), bytes, 5).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({
            "format": format, "result": result, "creditsCharged": credits,
            "privacy": "Files were sent to the API by the caller, processed in memory and not stored.",
        }),
        &[],
    ))
}

// ---- webhooks (57) ---------------------------------------------------------

fn hmac_sha256(key: &[u8], message: &[u8]) -> String {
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
    crate::security::hex_encode(&outer.finalize())
}

fn webhook_secret(state: &AppState, webhook_id: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(state.config.webhook_signing_pepper.as_bytes());
    hasher.update(b":");
    hasher.update(webhook_id.as_bytes());
    format!("whsec_{}", crate::security::hex_encode(&hasher.finalize()))
}

const WEBHOOK_EVENTS: &[&str] = &[
    "team.created",
    "share.grant_created",
    "share.expired",
    "api.diff_completed",
    "quota.warning",
    "webhook.test",
];

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WebhookRequest {
    team_id: Option<String>,
    url: String,
    events: Vec<String>,
}

fn webhook_json(hook: &Value) -> Value {
    json!({
        "id": s(hook, "id"), "teamId": hook.get("teamId"), "url": s(hook, "url"),
        "events": hook.get("events"), "ownerId": s(hook, "ownerId"),
        "createdAt": hook.get("createdAt"),
    })
}

async fn create_webhook(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    AppJson(body): AppJson<WebhookRequest>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    require_verified(&auth.account)?;
    if let Some(team_id) = &body.team_id {
        require_team_role(&state, team_id, auth.account.id, "admin").await?;
    }
    if body.events.is_empty()
        || body
            .events
            .iter()
            .any(|e| !WEBHOOK_EVENTS.contains(&e.as_str()))
    {
        return Err(ApiError::validation(format!(
            "events must be a non-empty subset of {}.",
            WEBHOOK_EVENTS.join(", ")
        )));
    }
    validate_outbound_url(&state, &body.url, true).await?;
    let id = new_id();
    let hook = json!({
        "id": id, "teamId": body.team_id, "url": body.url, "events": body.events,
        "ownerId": auth.account.id.to_string(), "createdAt": now(),
    });
    state.store.p4_put("webhooks", &id, hook.clone()).await?;
    audit(
        &state,
        Some(auth.account.id),
        "webhook.created",
        &id,
        json!({}),
    )
    .await;
    Ok(json_response(
        StatusCode::CREATED,
        json!({ "webhook": webhook_json(&hook), "secret": webhook_secret(&state, &id),
                "signature": "Header X-DiffViet-Signature: sha256=<HMAC-SHA256(secret, raw JSON body)>" }),
        &[],
    ))
}

async fn list_webhooks(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let hooks: Vec<Value> = state
        .store
        .p4_list("webhooks")
        .await?
        .into_iter()
        .filter(|h| s(h, "ownerId") == auth.account.id.to_string())
        .map(|h| webhook_json(&h))
        .collect();
    Ok(json_response(
        StatusCode::OK,
        json!({ "webhooks": hooks }),
        &[],
    ))
}

async fn delete_webhook(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let hook = state
        .store
        .p4_get("webhooks", &id)
        .await?
        .ok_or_else(|| ApiError::not_found("webhook_not_found", "Webhook does not exist."))?;
    let owner = s(&hook, "ownerId") == auth.account.id.to_string();
    let team_admin = match hook.get("teamId").and_then(Value::as_str) {
        Some(team_id) => team_role(&state, team_id, auth.account.id)
            .await?
            .map(|r| role_rank(&r) >= 3)
            .unwrap_or(false),
        None => false,
    };
    if !owner && !team_admin {
        return Err(ApiError::forbidden());
    }
    state.store.p4_delete("webhooks", &id).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "status": "ok", "deleted": true }),
        &[],
    ))
}

async fn deliver_webhook(state: &AppState, hook: &Value, event: &str, payload: Value) -> Value {
    let hook_id = s(hook, "id").to_string();
    let body = json!({
        "id": new_id(), "event": event, "createdAt": now(), "data": payload,
    });
    let raw = body.to_string();
    let signature = format!(
        "sha256={}",
        hmac_sha256(webhook_secret(state, &hook_id).as_bytes(), raw.as_bytes())
    );
    let client = reqwest::Client::builder()
        .timeout(StdDuration::from_secs(5))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .unwrap_or_default();
    let mut attempts = 0;
    let mut status_code: Option<u16> = None;
    let mut error: Option<String> = None;
    for attempt in 1..=3 {
        attempts = attempt;
        match client
            .post(s(hook, "url"))
            .header("content-type", "application/json")
            .header("x-diffviet-event", event)
            .header("x-diffviet-signature", &signature)
            .body(raw.clone())
            .send()
            .await
        {
            Ok(response) => {
                status_code = Some(response.status().as_u16());
                if response.status().is_success() {
                    error = None;
                    break;
                }
                error = Some(format!("receiver returned {}", response.status().as_u16()));
            }
            Err(err) => {
                error = Some(if err.is_timeout() {
                    "receiver timed out".to_string()
                } else {
                    "receiver unreachable".to_string()
                });
            }
        }
        if attempt < 3 {
            tokio::time::sleep(StdDuration::from_millis(200 * attempt)).await;
        }
    }
    let delivery_id = new_id();
    let delivery = json!({
        "id": delivery_id, "webhookId": hook_id, "event": event,
        "attempts": attempts, "statusCode": status_code,
        "success": error.is_none(), "error": error, "createdAt": now(),
    });
    let _ = state
        .store
        .p4_put("webhook_deliveries", &delivery_id, delivery.clone())
        .await;
    delivery
}

pub async fn emit_webhooks(state: &AppState, team_id: Option<&str>, event: &str, payload: Value) {
    let hooks = match state.store.p4_list("webhooks").await {
        Ok(hooks) => hooks,
        Err(_) => return,
    };
    for hook in hooks {
        let hook_team = hook.get("teamId").and_then(Value::as_str);
        let team_matches = match (team_id, hook_team) {
            (Some(team), Some(hook_team)) => team == hook_team,
            (None, None) => true,
            _ => false,
        };
        let subscribed = hook
            .get("events")
            .and_then(Value::as_array)
            .map(|events| events.iter().any(|e| e.as_str() == Some(event)))
            .unwrap_or(false);
        if team_matches && subscribed {
            deliver_webhook(state, &hook, event, payload.clone()).await;
        }
    }
}

async fn webhook_deliveries(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let hook = state
        .store
        .p4_get("webhooks", &id)
        .await?
        .ok_or_else(|| ApiError::not_found("webhook_not_found", "Webhook does not exist."))?;
    if s(&hook, "ownerId") != auth.account.id.to_string() {
        return Err(ApiError::forbidden());
    }
    let deliveries: Vec<Value> = state
        .store
        .p4_list("webhook_deliveries")
        .await?
        .into_iter()
        .filter(|d| s(d, "webhookId") == id)
        .collect();
    Ok(json_response(
        StatusCode::OK,
        json!({ "deliveries": deliveries }),
        &[],
    ))
}

async fn webhook_test(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
) -> ApiResult<Response> {
    let auth = authenticate(&state, &headers, &method).await?;
    let hook = state
        .store
        .p4_get("webhooks", &id)
        .await?
        .ok_or_else(|| ApiError::not_found("webhook_not_found", "Webhook does not exist."))?;
    if s(&hook, "ownerId") != auth.account.id.to_string() {
        return Err(ApiError::forbidden());
    }
    state
        .limiter
        .check(&format!("webhook-test:{id}"), 10, 3600)?;
    let delivery = deliver_webhook(
        &state,
        &hook,
        "webhook.test",
        json!({"message": "DiffViet webhook test"}),
    )
    .await;
    Ok(json_response(
        StatusCode::OK,
        json!({ "delivery": delivery }),
        &[],
    ))
}

// ---- SSRF-guarded URL fetch (60) -------------------------------------------

fn ip_is_blocked(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            v4.is_private()
                || v4.is_loopback()
                || v4.is_link_local()
                || v4.is_multicast()
                || v4.is_broadcast()
                || v4.is_unspecified()
                || v4.octets()[0] == 100 && (64..=127).contains(&v4.octets()[1])
                || v4.octets()[0] == 192 && v4.octets()[1] == 0
                || v4.octets()[0] >= 240
        }
        IpAddr::V6(v6) => {
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || v6.is_unique_local()
                || v6.is_unicast_link_local()
                || v6
                    .to_ipv4_mapped()
                    .map(|v4| ip_is_blocked(IpAddr::V4(v4)))
                    .unwrap_or(false)
        }
    }
}

/// Validate an outbound URL against SSRF rules. `allow_localhost` is only for
/// webhook receivers in development (mock receiver); URL fetch never allows it.
pub async fn validate_outbound_url(
    state: &AppState,
    raw: &str,
    webhook: bool,
) -> ApiResult<reqwest::Url> {
    let url = reqwest::Url::parse(raw).map_err(|_| ApiError::validation("URL is not valid."))?;
    let host = url
        .host_str()
        .ok_or_else(|| ApiError::validation("URL must have a host."))?
        .to_ascii_lowercase();
    let is_localhost = host == "localhost" || host.ends_with(".localhost");
    if webhook && is_localhost && state.config.webhook_allow_http_localhost {
        if url.scheme() != "http" && url.scheme() != "https" {
            return Err(ApiError::validation(
                "Webhook URL scheme must be http or https.",
            ));
        }
        return Ok(url);
    }
    if url.scheme() != "https" && !(webhook && url.scheme() == "http") {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "url_scheme_blocked",
            "Only https URLs are allowed.",
        ));
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(ApiError::validation(
            "URLs with credentials are not allowed.",
        ));
    }
    if is_localhost || host.ends_with(".local") || host.ends_with(".internal") {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "url_host_blocked",
            "Local/internal hosts are blocked (SSRF protection).",
        ));
    }
    if let Some(port) = url.port() {
        if port != 80 && port != 443 {
            return Err(ApiError::new(
                StatusCode::BAD_REQUEST,
                "url_port_blocked",
                "Only ports 80 and 443 are allowed.",
            ));
        }
    }
    if let Ok(ip) = host.parse::<IpAddr>() {
        if ip_is_blocked(ip) {
            return Err(ApiError::new(
                StatusCode::BAD_REQUEST,
                "url_host_blocked",
                "Private/loopback/link-local addresses are blocked (SSRF protection).",
            ));
        }
        return Ok(url);
    }
    // Resolve and require every answer to be public. Note: a TOCTOU window
    // remains between this check and connect; redirects are re-validated and
    // the fetch is size/time capped. Pinning the validated IP with TLS SNI is
    // the documented follow-up before production exposure.
    let port = url.port_or_known_default().unwrap_or(443);
    let addrs: Vec<_> = tokio::net::lookup_host((host.as_str(), port))
        .await
        .map_err(|_| ApiError::validation("Host could not be resolved."))?
        .collect();
    if addrs.is_empty() || addrs.iter().any(|addr| ip_is_blocked(addr.ip())) {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "url_host_blocked",
            "Host resolves to a private/loopback/link-local address (SSRF protection).",
        ));
    }
    Ok(url)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UrlFetchRequest {
    url: String,
}

async fn url_fetch(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    AppJson(body): AppJson<UrlFetchRequest>,
) -> ApiResult<Response> {
    // Signed-in users, or API keys with url:fetch scope.
    let (owner_id, team_id, api_key_id) = if headers.get("x-api-key").is_some() {
        let ctx = authenticate_api_key(&state, &headers, "url:fetch").await?;
        (
            ctx.owner_id,
            ctx.team_id.clone(),
            Some(s(&ctx.key, "id").to_string()),
        )
    } else {
        let auth = authenticate(&state, &headers, &method).await?;
        require_verified(&auth.account)?;
        state
            .limiter
            .check(&format!("url-fetch:{}", auth.account.id), 30, 3600)?;
        (auth.account.id, None, None)
    };
    let client = reqwest::Client::builder()
        .timeout(StdDuration::from_secs(state.config.url_fetch_timeout_secs))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| ApiError::internal())?;
    let mut current = validate_outbound_url(&state, &body.url, false).await?;
    let mut response = None;
    for _ in 0..=3 {
        let resp = client
            .get(current.clone())
            .header(
                "accept",
                "text/plain, application/json, text/csv, */*;q=0.1",
            )
            .send()
            .await
            .map_err(|_| {
                ApiError::new(
                    StatusCode::BAD_GATEWAY,
                    "url_fetch_failed",
                    "Could not fetch the URL.",
                )
            })?;
        if resp.status().is_redirection() {
            let location = resp
                .headers()
                .get(reqwest::header::LOCATION)
                .and_then(|v| v.to_str().ok())
                .ok_or_else(|| ApiError::validation("Redirect without Location."))?;
            let next = current
                .join(location)
                .map_err(|_| ApiError::validation("Invalid redirect Location."))?;
            current = validate_outbound_url(&state, next.as_str(), false).await?;
            continue;
        }
        response = Some(resp);
        break;
    }
    let mut resp = response.ok_or_else(|| ApiError::validation("Too many redirects."))?;
    if !resp.status().is_success() {
        return Err(ApiError::new(
            StatusCode::BAD_GATEWAY,
            "url_fetch_failed",
            format!("Remote server returned {}.", resp.status().as_u16()),
        ));
    }
    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default()
        .to_string();
    let allowed_type = content_type.starts_with("text/")
        || content_type.contains("json")
        || content_type.contains("xml")
        || content_type.contains("csv")
        || content_type.is_empty();
    if !allowed_type {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "url_content_type_blocked",
            "Only text-like content types can be fetched for diffing.",
        ));
    }
    if let Some(len) = resp.content_length() {
        if len as usize > state.config.url_fetch_max_bytes {
            return Err(ApiError::payload_too_large(
                "Remote file exceeds the fetch size limit.",
            ));
        }
    }
    let mut bytes: Vec<u8> = Vec::new();
    while let Some(chunk) = resp.chunk().await.map_err(|_| {
        ApiError::new(
            StatusCode::BAD_GATEWAY,
            "url_fetch_failed",
            "Could not read the remote file.",
        )
    })? {
        bytes.extend_from_slice(&chunk);
        if bytes.len() > state.config.url_fetch_max_bytes {
            return Err(ApiError::payload_too_large(
                "Remote file exceeds the fetch size limit.",
            ));
        }
    }
    record_usage(
        &state,
        owner_id,
        team_id,
        api_key_id,
        "url-fetch",
        bytes.len(),
        1,
    )
    .await;
    Ok(json_response(
        StatusCode::OK,
        json!({
            "content": String::from_utf8_lossy(&bytes),
            "contentType": content_type, "size": bytes.len(),
            "finalUrl": current.to_string(),
        }),
        &[],
    ))
}

// ---- OIDC SSO (61) + GitHub connect frame (59) -----------------------------

async fn oidc_status(State(state): State<AppState>) -> Response {
    json_response(
        StatusCode::OK,
        json!({
            "oidcEnabled": state.config.oidc_configured(),
            "issuer": state.config.oidc_issuer,
            "samlEnabled": false,
            "note": "OIDC SSO: discovery/authorize/token exchange with RS256 id_token verification against the provider JWKS (iss/aud/exp/nonce checked); a session is issued only after verification and a verified email claim. SAML is not implemented.",
        }),
        &[],
    )
}

fn oidc_http_client() -> ApiResult<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(StdDuration::from_secs(10))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| ApiError::internal())
}

/// Read a provider JSON response with a hard size cap. Provider endpoints
/// come from the discovery document, so every URL goes through the same
/// SSRF guard as user-supplied fetch URLs before any request is made.
async fn oidc_read_json(response: reqwest::Response) -> ApiResult<Value> {
    if !response.status().is_success() {
        return Err(oidc_failed());
    }
    let bytes = response.bytes().await.map_err(|_| oidc_failed())?;
    if bytes.len() > 256 * 1024 {
        return Err(oidc_failed());
    }
    serde_json::from_slice(&bytes).map_err(|_| oidc_failed())
}

async fn oidc_discovery(state: &AppState) -> ApiResult<Value> {
    let issuer = state
        .config
        .oidc_issuer
        .clone()
        .ok_or_else(oidc_not_configured)?;
    let url = format!(
        "{}/.well-known/openid-configuration",
        issuer.trim_end_matches('/')
    );
    let url = validate_outbound_url(state, &url, false)
        .await
        .map_err(|_| oidc_failed())?;
    let doc = oidc_read_json(
        oidc_http_client()?
            .get(url)
            .send()
            .await
            .map_err(|_| oidc_failed())?,
    )
    .await?;
    if s(&doc, "issuer").trim_end_matches('/') != issuer.trim_end_matches('/') {
        return Err(oidc_failed());
    }
    Ok(doc)
}

fn oidc_not_configured() -> ApiError {
    ApiError::new(
        StatusCode::SERVICE_UNAVAILABLE,
        "oidc_not_configured",
        "OIDC SSO is not configured (set OIDC_ISSUER/CLIENT_ID/CLIENT_SECRET/REDIRECT_URI).",
    )
}
fn oidc_failed() -> ApiError {
    ApiError::new(
        StatusCode::BAD_GATEWAY,
        "oidc_failed",
        "OIDC provider interaction failed.",
    )
}

async fn oidc_start(State(state): State<AppState>) -> ApiResult<Response> {
    if !state.config.oidc_configured() {
        return Err(oidc_not_configured());
    }
    let doc = oidc_discovery(&state).await?;
    let authorize = s(&doc, "authorization_endpoint").to_string();
    if authorize.is_empty() {
        return Err(oidc_failed());
    }
    let oidc_state = random_token();
    let nonce = random_token();
    state
        .store
        .p4_put(
            "oidc_states",
            &hash_token(&oidc_state),
            json!({
                "id": hash_token(&oidc_state), "nonceHash": hash_token(&nonce),
                "expiresAt": now() + Duration::minutes(10), "createdAt": now(),
            }),
        )
        .await?;
    let redirect_uri = state.config.oidc_redirect_uri.clone().unwrap();
    let client_id = state.config.oidc_client_id.clone().unwrap();
    let url = format!(
        "{authorize}?response_type=code&scope=openid%20email%20profile&client_id={}&redirect_uri={}&state={}&nonce={}",
        urlencoding(&client_id),
        urlencoding(&redirect_uri),
        urlencoding(&oidc_state),
        urlencoding(&nonce),
    );
    Ok(Redirect::temporary(&url).into_response())
}

fn urlencoding(raw: &str) -> String {
    raw.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

#[derive(Deserialize)]
struct OidcCallbackQuery {
    code: Option<String>,
    state: Option<String>,
}

async fn oidc_callback(
    State(state): State<AppState>,
    Query(query): Query<OidcCallbackQuery>,
) -> ApiResult<Response> {
    if !state.config.oidc_configured() {
        return Err(oidc_not_configured());
    }
    let code = query.code.ok_or_else(oidc_failed)?;
    let oidc_state = query.state.ok_or_else(oidc_failed)?;
    let state_key = hash_token(&oidc_state);
    let stored = state
        .store
        .p4_get("oidc_states", &state_key)
        .await?
        .ok_or_else(oidc_failed)?;
    state.store.p4_delete("oidc_states", &state_key).await?;
    let expires: DateTime<Utc> = s(&stored, "expiresAt").parse().unwrap_or(now());
    if expires <= now() {
        return Err(oidc_failed());
    }
    let doc = oidc_discovery(&state).await?;
    let token_endpoint = s(&doc, "token_endpoint").to_string();
    let jwks_uri = s(&doc, "jwks_uri").to_string();
    if token_endpoint.is_empty() || jwks_uri.is_empty() {
        return Err(oidc_failed());
    }
    let client = oidc_http_client()?;
    let token_url = validate_outbound_url(&state, &token_endpoint, false)
        .await
        .map_err(|_| oidc_failed())?;
    let token_response = oidc_read_json(
        client
            .post(token_url)
            .form(&[
                ("grant_type", "authorization_code"),
                ("code", code.as_str()),
                (
                    "redirect_uri",
                    state
                        .config
                        .oidc_redirect_uri
                        .as_deref()
                        .unwrap_or_default(),
                ),
                (
                    "client_id",
                    state.config.oidc_client_id.as_deref().unwrap_or_default(),
                ),
                (
                    "client_secret",
                    state
                        .config
                        .oidc_client_secret
                        .as_deref()
                        .unwrap_or_default(),
                ),
            ])
            .send()
            .await
            .map_err(|_| oidc_failed())?,
    )
    .await?;
    let id_token = s(&token_response, "id_token").to_string();
    if id_token.is_empty() {
        return Err(oidc_failed());
    }
    let nonce_hash = s(&stored, "nonceHash").to_string();
    let verified = verify_oidc_id_token(&state, &client, &jwks_uri, &id_token, &nonce_hash).await?;
    // Account linking is by email (same rule as Google/GitHub OAuth), so a
    // session is issued only when the provider asserts a verified email.
    let email = match (&verified.email, verified.email_verified) {
        (Some(email), true) => email.clone(),
        _ => return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "oidc_email_not_verified",
            "The identity provider did not assert a verified email address; no session was issued.",
        )),
    };
    let issuer = state.config.oidc_issuer.clone().unwrap_or_default();
    let profile = OAuthProfile {
        subject: verified.subject.clone(),
        email,
        display_name: verified.display_name.clone(),
    };
    let account = upsert_oauth_account(
        &state,
        &format!("oidc:{}", issuer.trim_end_matches('/')),
        &profile,
    )
    .await?;
    if account.status != "active" {
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "account_disabled",
            "This account has been disabled.",
        ));
    }
    ensure_account_defaults(&state, account.id).await?;
    let tokens = create_session(&state, account.id, None).await?;
    if let Some(redirect) = &state.config.oauth_success_redirect {
        let cookies = session_cookies(&state, &tokens);
        let mut response =
            json_response(StatusCode::FOUND, json!({ "status": "redirect" }), &cookies);
        if let Ok(value) = redirect.parse::<axum::http::HeaderValue>() {
            response
                .headers_mut()
                .insert(axum::http::header::LOCATION, value);
        }
        return Ok(response);
    }
    let plan = plan_of(&state, account.id).await?;
    let cookies = session_cookies(&state, &tokens);
    Ok(json_response(
        StatusCode::OK,
        json!({
            "account": account_json(&account),
            "plan": plan,
            "accessToken": tokens.access_token,
            "csrfToken": tokens.csrf_token,
            "tokenType": "Bearer",
            "expiresIn": state.config.access_ttl_secs,
        }),
        &cookies,
    ))
}

/// Verify an id_token against the provider JWKS (#61). Cached keys are tried
/// first; on a cache miss — or a signature failure that may mean the
/// provider rotated keys under the same `kid` — the JWKS is refetched once
/// through the SSRF guard and verification retried. Any other failure is
/// final and no session is issued.
async fn verify_oidc_id_token(
    state: &AppState,
    client: &reqwest::Client,
    jwks_uri: &str,
    id_token: &str,
    nonce_hash: &str,
) -> ApiResult<VerifiedIdToken> {
    let issuer = state.config.oidc_issuer.clone().unwrap_or_default();
    let audience = state.config.oidc_client_id.clone().unwrap_or_default();
    let expected = ExpectedClaims {
        issuer: &issuer,
        audience: &audience,
        nonce_hash,
        now_unix: now().timestamp(),
    };
    let invalid = |err: OidcVerifyError| {
        tracing::warn!(error = %err, "OIDC id_token verification failed");
        ApiError::new(
            StatusCode::UNAUTHORIZED,
            "oidc_token_invalid",
            "The identity provider token could not be verified; no session was issued.",
        )
    };
    let kid = token_kid(id_token).map_err(invalid)?;
    if let Some(kid) = &kid {
        if let Some(key) = global_jwks_cache().get(jwks_uri, kid) {
            match verify_id_token_with_key(id_token, &key, &expected) {
                Ok(verified) => return Ok(verified),
                Err(OidcVerifyError::BadSignature) => {
                    // Possible key rotation: fall through to one refetch.
                }
                Err(err) => return Err(invalid(err)),
            }
        }
    }
    let jwks_url = validate_outbound_url(state, jwks_uri, false)
        .await
        .map_err(|_| oidc_failed())?;
    let jwks = oidc_read_json(
        client
            .get(jwks_url)
            .send()
            .await
            .map_err(|_| oidc_failed())?,
    )
    .await?;
    global_jwks_cache().insert_jwks(jwks_uri, &jwks);
    verify_id_token(id_token, &jwks, &expected).map_err(invalid)
}

async fn github_connect_frame(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    let _auth = authenticate(&state, &headers, &method).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({
            "mode": "client-token",
            "note": "GitHub diff runs in the browser. A personal token, if provided, stays in sessionStorage and is sent only to GitHub, never stored on DiffViet servers.",
        }),
        &[],
    ))
}

async fn github_disconnect(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    let _auth = authenticate(&state, &headers, &method).await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "status": "ok", "note": "No GitHub token is stored server-side; clear it in the browser." }),
        &[],
    ))
}

// ---- platform admin (62) ---------------------------------------------------

async fn require_platform_admin(
    state: &AppState,
    headers: &HeaderMap,
    method: &Method,
) -> ApiResult<Option<Uuid>> {
    if let Some(expected) = &state.config.admin_cleanup_token {
        let presented = headers
            .get("x-admin-token")
            .and_then(|v| v.to_str().ok())
            .unwrap_or_default();
        if !presented.is_empty() && constant_time_eq(presented, expected) {
            return Ok(None);
        }
    }
    let auth = authenticate(state, headers, method).await?;
    if state
        .config
        .platform_admin_emails
        .iter()
        .any(|email| email == &auth.account.email)
    {
        Ok(Some(auth.account.id))
    } else {
        Err(ApiError::forbidden())
    }
}

async fn admin_usage(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    require_platform_admin(&state, &headers, &method).await?;
    let accounts = state.store.list_accounts().await?;
    let shares = state.store.list_all_shares().await?;
    let usage = state.store.p4_list("usage_records").await?;
    let teams = state.store.p4_list("teams").await?;
    let api_keys = state.store.p4_list("api_keys").await?;
    let total_credits: i64 = usage
        .iter()
        .map(|r| r.get("credits").and_then(Value::as_i64).unwrap_or(0))
        .sum();
    Ok(json_response(
        StatusCode::OK,
        json!({
            "accounts": accounts.len(),
            "disabledAccounts": accounts.iter().filter(|a| a.status != "active").count(),
            "teams": teams.len(), "shares": shares.len(),
            "apiKeys": api_keys.len(),
            "revokedApiKeys": api_keys.iter().filter(|k| k.get("revokedAt").map(|v| !v.is_null()).unwrap_or(false)).count(),
            "usageRecords": usage.len(), "totalCredits": total_credits,
            "note": "Aggregates only; diff content is never stored or shown.",
        }),
        &[],
    ))
}

async fn admin_accounts(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    require_platform_admin(&state, &headers, &method).await?;
    let mut accounts = Vec::new();
    for account in state.store.list_accounts().await? {
        let plan = plan_of(&state, account.id).await?;
        let used = credits_used(&state, account.id, None).await?;
        let limit = credit_limit(&state, account.id).await?;
        accounts.push(json!({
            "id": account.id, "email": account.email,
            "displayName": account.display_name, "status": account.status,
            "emailVerified": account.email_verified, "plan": plan,
            "apiCreditsUsed": used, "apiMonthlyCredits": limit,
            "createdAt": account.created_at,
        }));
    }
    Ok(json_response(
        StatusCode::OK,
        json!({ "accounts": accounts }),
        &[],
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AdminLimitsRequest {
    status: Option<String>,
    api_monthly_credits: Option<i64>,
}

async fn admin_account_limits(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
    Path(id): Path<String>,
    AppJson(body): AppJson<AdminLimitsRequest>,
) -> ApiResult<Response> {
    let actor = require_platform_admin(&state, &headers, &method).await?;
    let account_id: Uuid = id
        .parse()
        .map_err(|_| ApiError::validation("accountId must be a UUID."))?;
    let mut account = state
        .store
        .get_account_by_id(account_id)
        .await?
        .ok_or_else(|| ApiError::not_found("account_not_found", "Account does not exist."))?;
    if let Some(status) = &body.status {
        if status != "active" && status != "disabled" {
            return Err(ApiError::validation("status must be active or disabled."));
        }
        account.status = status.clone();
        account.updated_at = now();
        state.store.update_account(account.clone()).await?;
        if status == "disabled" {
            state.store.revoke_all_sessions(account_id, now()).await?;
        }
    }
    if let Some(credits) = body.api_monthly_credits {
        if credits < 0 {
            return Err(ApiError::validation("apiMonthlyCredits must be >= 0."));
        }
        state
            .store
            .p4_put(
                "account_limits",
                &account_id.to_string(),
                json!({
                    "id": account_id.to_string(), "apiMonthlyCredits": credits,
                    "updatedAt": now(),
                }),
            )
            .await?;
    }
    audit(
        &state,
        actor,
        "admin.account_limits_changed",
        &id,
        json!({ "status": body.status, "apiMonthlyCredits": body.api_monthly_credits }),
    )
    .await;
    Ok(json_response(
        StatusCode::OK,
        json!({
            "account": { "id": account.id, "email": account.email, "status": account.status },
            "apiMonthlyCredits": credit_limit(&state, account_id).await?,
        }),
        &[],
    ))
}

async fn admin_audit_logs(
    State(state): State<AppState>,
    headers: HeaderMap,
    method: Method,
) -> ApiResult<Response> {
    require_platform_admin(&state, &headers, &method).await?;
    let mut logs = state.store.p4_list("audit_logs").await?;
    logs.sort_by(|a, b| s(b, "createdAt").cmp(s(a, "createdAt")));
    logs.truncate(200);
    Ok(json_response(
        StatusCode::OK,
        json!({ "auditLogs": logs }),
        &[],
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hmac_matches_rfc4231_vector() {
        // RFC 4231 test case 2.
        assert_eq!(
            hmac_sha256(b"Jefe", b"what do ya want for nothing?"),
            "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
        );
    }

    #[test]
    fn ssrf_ip_blocking() {
        for raw in [
            "127.0.0.1",
            "10.0.0.1",
            "192.168.1.1",
            "172.16.0.1",
            "169.254.169.254",
            "100.64.0.1",
            "::1",
            "fe80::1",
            "fd00::1",
            "::ffff:127.0.0.1",
        ] {
            assert!(ip_is_blocked(raw.parse().unwrap()), "{raw}");
        }
        assert!(!ip_is_blocked("8.8.8.8".parse().unwrap()));
        assert!(!ip_is_blocked("2606:4700:4700::1111".parse().unwrap()));
    }

    #[test]
    fn line_and_json_diff() {
        let result = line_diff("a\nb\nc", "a\nB\nc\nd", false, false);
        assert_eq!(result["stats"]["added"], 2);
        assert_eq!(result["stats"]["removed"], 1);
        let same = line_diff("Hello World", "hello   world", true, true);
        assert_eq!(same["identical"], true);
        let json_result = json_diff(&json!({"a":1,"b":[1,2]}), &json!({"a":2,"b":[1,3]}));
        assert_eq!(json_result["changes"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn csv_and_image_diff() {
        let result = csv_diff("a,b\n1,2", "a,b\n1,3");
        assert_eq!(result["changes"].as_array().unwrap().len(), 1);
        let ppm = |pixel: [u8; 3]| {
            let mut data = b"P6\n1 1\n255\n".to_vec();
            data.extend_from_slice(&pixel);
            data
        };
        let image = image_diff(&ppm([255, 0, 0]), &ppm([0, 0, 0]), None).unwrap();
        assert_eq!(image["stats"]["differentPixels"], 1);
    }
    fn encode_png(width: u32, height: u32, rgba: &[u8]) -> Vec<u8> {
        let mut out = Vec::new();
        let mut encoder = png::Encoder::new(&mut out, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().unwrap();
        writer.write_image_data(rgba).unwrap();
        writer.finish().unwrap();
        out
    }

    #[test]
    fn png_and_jpeg_image_diff() {
        // PNG encoded in-test with the same crate the decoder uses.
        let red = encode_png(2, 1, &[255, 0, 0, 255, 255, 0, 0, 255]);
        let mixed = encode_png(2, 1, &[255, 0, 0, 255, 0, 0, 0, 255]);
        let image = image_diff(&red, &mixed, None).unwrap();
        assert_eq!(image["stats"]["differentPixels"], 1);
        assert_eq!(image["stats"]["width"], 2);
        let same = image_diff(&red, &red, None).unwrap();
        assert_eq!(same["identical"], true);

        // JPEG byte fixtures: 8x8 solid red vs solid black (quality 100,
        // generated with Pillow; embedded because zune-jpeg has no encoder).
        use base64::Engine;
        let decode = |b64: &str| {
            base64::engine::general_purpose::STANDARD
                .decode(b64)
                .unwrap()
        };
        let jpeg_red = decode("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8X6KKK/ynP+/g/9k=");
        let jpeg_black = decode("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD/AD/6KKKAP//Z");
        let image = image_diff(&jpeg_red, &jpeg_black, None).unwrap();
        assert_eq!(image["stats"]["width"], 8);
        assert_eq!(image["stats"]["differentPixels"], 64);
        let same = image_diff(&jpeg_red, &jpeg_red, None).unwrap();
        assert_eq!(same["identical"], true);
        // Cross-format: PNG red vs JPEG red of the same size is near-equal
        // (JPEG is lossy, so only the dimensions are asserted).
        let png_red = encode_png(8, 8, &[255, 0, 0, 255].repeat(64));
        let cross = image_diff(&png_red, &jpeg_red, None).unwrap();
        assert_eq!(cross["stats"]["totalPixels"], 64);
    }

    #[test]
    fn image_decode_rejects_bomb_and_garbage() {
        // Patch a 1x1 PNG header to claim 100000x100000 and fix the IHDR
        // CRC so the decoder reaches our dimension check.
        let mut bomb = encode_png(1, 1, &[0, 0, 0, 255]);
        bomb[16..20].copy_from_slice(&100_000u32.to_be_bytes());
        bomb[20..24].copy_from_slice(&100_000u32.to_be_bytes());
        let crc = crc32(&bomb[12..29]);
        bomb[29..33].copy_from_slice(&crc.to_be_bytes());
        assert!(decode_image(&bomb).is_err());
        assert!(decode_image(b"\x89PNG\r\n\x1a\nnot-a-png").is_err());
        assert!(decode_image(b"\xff\xd8not-a-jpeg").is_err());
        assert!(decode_image(b"GIF89a......").is_err());
    }

    fn crc32(data: &[u8]) -> u32 {
        let mut crc = 0xffff_ffffu32;
        for &byte in data {
            crc ^= byte as u32;
            for _ in 0..8 {
                crc = if crc & 1 != 0 {
                    (crc >> 1) ^ 0xedb8_8320
                } else {
                    crc >> 1
                };
            }
        }
        !crc
    }
}
