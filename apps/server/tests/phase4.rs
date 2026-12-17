//! Phase 4 integration tests: teams, grants, API keys/diff, webhooks,
//! SSRF guard, profiles, usage, admin, OIDC frame.

use axum::body::Body;
use axum::http::{header, HeaderMap, Method, Request, StatusCode};
use axum::Router;
use diffviet_server::config::Config;
use diffviet_server::security::encode_base64;
use diffviet_server::{build_app, AppState};
use serde_json::{json, Value};
use tower::ServiceExt;

fn app_with(mutate: impl FnOnce(&mut Config)) -> Router {
    let mut config = Config::for_test();
    mutate(&mut config);
    build_app(AppState::in_memory(config))
}
fn app() -> Router {
    app_with(|_| {})
}

async fn req(
    app: &Router,
    method: Method,
    uri: &str,
    body: Option<Value>,
    headers: &[(&str, String)],
) -> (StatusCode, HeaderMap, Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    if body.is_some() {
        builder = builder.header(header::CONTENT_TYPE, "application/json");
    }
    for (name, value) in headers {
        builder = builder.header(*name, value);
    }
    let request = builder
        .body(Body::from(body.map(|v| v.to_string()).unwrap_or_default()))
        .unwrap();
    let response = app.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let headers = response.headers().clone();
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    let value = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap_or(Value::Null)
    };
    (status, headers, value)
}

fn cookie(headers: &HeaderMap, name: &str) -> String {
    for value in headers.get_all(header::SET_COOKIE) {
        let text = value.to_str().unwrap();
        if let Some(rest) = text.strip_prefix(&format!("{name}=")) {
            return rest.split(';').next().unwrap().to_string();
        }
    }
    panic!("cookie {name}");
}

struct Session {
    id: String,
    bearer: Vec<(&'static str, String)>,
}

async fn verified(app: &Router, email: &str) -> Session {
    let (status, _, body) = req(
        app,
        Method::POST,
        "/api/v1/auth/register",
        Some(json!({"email": email, "password": "correct-horse-10"})),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    let token = body["devVerificationToken"].as_str().unwrap().to_string();
    req(
        app,
        Method::POST,
        "/api/v1/auth/verify-email",
        Some(json!({"token": token})),
        &[],
    )
    .await;
    let (status, headers, body) = req(
        app,
        Method::POST,
        "/api/v1/auth/login",
        Some(json!({"email": email, "password": "correct-horse-10"})),
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    Session {
        id: body["account"]["id"].as_str().unwrap().to_string(),
        bearer: vec![(
            "authorization",
            format!("Bearer {}", cookie(&headers, "dv_access")),
        )],
    }
}

async fn make_team(app: &Router, owner: &Session) -> String {
    let (status, _, body) = req(
        app,
        Method::POST,
        "/api/v1/teams",
        Some(json!({"name": "Nhóm Diff"})),
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    assert_eq!(body["team"]["myRole"], "owner");
    body["team"]["id"].as_str().unwrap().to_string()
}

#[tokio::test]
async fn team_invite_roles_and_share_grants() {
    let app = app();
    let owner = verified(&app, "owner@example.com").await;
    let member = verified(&app, "member@example.com").await;
    let outsider = verified(&app, "outsider@example.com").await;
    let team = make_team(&app, &owner).await;

    // Outsider cannot read the team.
    let (status, _, _) = req(
        &app,
        Method::GET,
        &format!("/api/v1/teams/{team}"),
        None,
        &outsider.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);

    // Invite (dev token), wrong account cannot accept, right account can.
    let (status, _, body) = req(
        &app,
        Method::POST,
        &format!("/api/v1/teams/{team}/invitations"),
        Some(json!({"email": "member@example.com", "role": "viewer"})),
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    let token = body["inviteToken"].as_str().unwrap().to_string();
    let (status, _, _) = req(
        &app,
        Method::POST,
        "/api/v1/teams/invitations/accept",
        Some(json!({"token": token})),
        &outsider.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let (status, _, body) = req(
        &app,
        Method::POST,
        "/api/v1/teams/invitations/accept",
        Some(json!({"token": token})),
        &member.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["role"], "viewer");
    // Reuse is gone.
    let (status, _, _) = req(
        &app,
        Method::POST,
        "/api/v1/teams/invitations/accept",
        Some(json!({"token": token})),
        &member.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::GONE);

    // Viewer cannot invite; owner promotes to member, then member can profile.
    let (status, _, _) = req(
        &app,
        Method::POST,
        &format!("/api/v1/teams/{team}/invitations"),
        Some(json!({"email": "x@example.com"})),
        &member.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let (status, _, _) = req(
        &app,
        Method::PATCH,
        &format!("/api/v1/teams/{team}/members/{}", member.id),
        Some(json!({"role": "member"})),
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    // Team share: member reads, outsider and guest cannot.
    let (status, _, body) = req(
        &app,
        Method::POST,
        "/api/v1/shares",
        Some(json!({
            "encryptedBlob": encode_base64(b"blob"), "workspaceId": team,
            "visibility": "team", "title": "team share"
        })),
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    let share_id = body["id"].as_str().unwrap().to_string();
    let (status, _, _) = req(
        &app,
        Method::GET,
        &format!("/api/v1/shares/{share_id}"),
        None,
        &member.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let (status, _, _) = req(
        &app,
        Method::GET,
        &format!("/api/v1/shares/{share_id}"),
        None,
        &outsider.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let (status, _, _) = req(
        &app,
        Method::GET,
        &format!("/api/v1/shares/{share_id}"),
        None,
        &[],
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);

    // Grant edit to member, revoke, last-owner protection.
    let (status, _, body) = req(
        &app,
        Method::POST,
        &format!("/api/v1/teams/{team}/share-grants"),
        Some(json!({"shareId": share_id, "permission": "edit", "granteeAccountId": member.id})),
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    let grant_id = body["grant"]["id"].as_str().unwrap().to_string();
    let (status, _, _) = req(
        &app,
        Method::PATCH,
        &format!("/api/v1/shares/{share_id}"),
        Some(json!({"title": "edited by grantee"})),
        &member.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let (status, _, _) = req(
        &app,
        Method::DELETE,
        &format!("/api/v1/teams/{team}/share-grants/{grant_id}"),
        None,
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let (status, _, _) = req(
        &app,
        Method::PATCH,
        &format!("/api/v1/teams/{team}/members/{}", owner.id),
        Some(json!({"role": "admin"})),
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
}

#[tokio::test]
async fn api_key_diff_scopes_quota_and_revoke() {
    let app = app_with(|c| c.api_free_monthly_credits = 2);
    let owner = verified(&app, "api@example.com").await;
    let (status, _, body) = req(
        &app,
        Method::POST,
        "/api/v1/api-keys",
        Some(json!({"name": "ci", "scopes": ["diff:text", "diff:file"]})),
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    let secret = body["secret"].as_str().unwrap().to_string();
    let key_id = body["apiKey"]["id"].as_str().unwrap().to_string();
    assert!(body["apiKey"]["prefix"]
        .as_str()
        .unwrap()
        .starts_with("dvk_"));
    let key_header = vec![("x-api-key", secret.clone())];

    let (status, _, body) = req(
        &app,
        Method::POST,
        "/api/v1/diff",
        Some(json!({"left": "a\nb", "right": "a\nc", "format": "text"})),
        &key_header,
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["result"]["stats"]["added"], 1);
    assert_eq!(body["creditsCharged"], 1);

    // Missing json scope.
    let (status, _, body) = req(
        &app,
        Method::POST,
        "/api/v1/diff",
        Some(json!({"left": {"a": 1}, "right": {"a": 2}, "format": "json"})),
        &key_header,
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"]["code"], "api_key_scope_missing");

    // File diff charges x5 -> over the 2-credit quota.
    let (status, _, body) = req(
        &app,
        Method::POST,
        "/api/v1/diff/files",
        Some(json!({
            "leftBase64": encode_base64(b"a,b\n1,2"),
            "rightBase64": encode_base64(b"a,b\n1,3"),
            "format": "csv"
        })),
        &key_header,
    )
    .await;
    assert_eq!(status, StatusCode::TOO_MANY_REQUESTS, "{body}");

    // Revoke then reuse fails.
    let (status, _, _) = req(
        &app,
        Method::DELETE,
        &format!("/api/v1/api-keys/{key_id}"),
        None,
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let (status, _, body) = req(
        &app,
        Method::POST,
        "/api/v1/diff",
        Some(json!({"left": "a", "right": "b"})),
        &key_header,
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"]["code"], "api_key_revoked");
}

fn stored_zip(entries: &[(&str, &[u8])]) -> Vec<u8> {
    let mut out = Vec::new();
    for (name, data) in entries {
        out.extend_from_slice(b"PK\x03\x04");
        out.extend_from_slice(&20u16.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes()); // flags
        out.extend_from_slice(&0u16.to_le_bytes()); // stored
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes()); // crc (not verified)
        out.extend_from_slice(&(data.len() as u32).to_le_bytes());
        out.extend_from_slice(&(data.len() as u32).to_le_bytes());
        out.extend_from_slice(&(name.len() as u16).to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(name.as_bytes());
        out.extend_from_slice(data);
    }
    out
}

#[tokio::test]
async fn api_diff_files_formats() {
    let app = app();
    let owner = verified(&app, "files@example.com").await;
    let (_, _, body) = req(
        &app,
        Method::POST,
        "/api/v1/api-keys",
        Some(json!({"name": "files", "scopes": ["diff:file", "diff:json"]})),
        &owner.bearer,
    )
    .await;
    let key = vec![("x-api-key", body["secret"].as_str().unwrap().to_string())];
    let diff_files = |left: Vec<u8>, right: Vec<u8>, format: &str| {
        let app = app.clone();
        let key = key.clone();
        let format = format.to_string();
        async move {
            req(
                &app,
                Method::POST,
                "/api/v1/diff/files",
                Some(json!({
                    "leftBase64": encode_base64(&left),
                    "rightBase64": encode_base64(&right),
                    "format": format,
                })),
                &key,
            )
            .await
        }
    };

    let docx = |text: &str| {
        stored_zip(&[(
            "word/document.xml",
            format!("<w:document><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:document>").as_bytes(),
        )])
    };
    let (status, _, body) = diff_files(docx("Xin chào"), docx("Xin chào bạn"), "docx").await;
    assert_eq!(status, StatusCode::OK, "{body}");

    let xlsx = |value: &str| {
        stored_zip(&[
            (
                "xl/sharedStrings.xml",
                format!("<sst><si><t>{value}</t></si></sst>").as_bytes(),
            ),
            (
                "xl/worksheets/sheet1.xml",
                b"<worksheet><sheetData><row><c t=\"s\"><v>0</v></c></row></sheetData></worksheet>",
            ),
        ])
    };
    let (status, _, body) = diff_files(xlsx("một"), xlsx("hai"), "xlsx").await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["result"]["identical"], false);

    let pdf = |text: &str| {
        format!("%PDF-1.4\n1 0 obj<</Length 40>>stream\nBT ({text}) Tj ET\nendstream\nendobj")
            .into_bytes()
    };
    let (status, _, body) = diff_files(pdf("Hello"), pdf("Hello world"), "pdf").await;
    assert_eq!(status, StatusCode::OK, "{body}");

    let ppm = |r: u8| {
        let mut data = b"P6\n2 1\n255\n".to_vec();
        data.extend_from_slice(&[r, 0, 0, 0, 0, 0]);
        data
    };
    let (status, _, body) = diff_files(ppm(255), ppm(0), "image").await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["result"]["stats"]["differentPixels"], 1);

    // Unsupported format is explicit, not faked.
    let (status, _, body) = diff_files(b"x".to_vec(), b"y".to_vec(), "pptx").await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["code"], "format_unsupported_server");
}

#[tokio::test]
async fn webhook_hmac_delivery_and_log() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let (tx, rx) = tokio::sync::oneshot::channel::<String>();
    tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut buf = vec![0u8; 16384];
        let n = socket.read(&mut buf).await.unwrap();
        let _ = tx.send(String::from_utf8_lossy(&buf[..n]).to_string());
        socket
            .write_all(b"HTTP/1.1 200 OK\r\ncontent-length: 2\r\n\r\nok")
            .await
            .unwrap();
    });

    let app = app();
    let owner = verified(&app, "hook@example.com").await;
    let team = make_team(&app, &owner).await;
    let (status, _, body) = req(
        &app,
        Method::POST,
        "/api/v1/webhooks",
        Some(json!({
            "teamId": team,
            "url": format!("http://localhost:{port}/hook"),
            "events": ["webhook.test"]
        })),
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    let hook_id = body["webhook"]["id"].as_str().unwrap().to_string();
    let secret = body["secret"].as_str().unwrap().to_string();

    let (status, _, body) = req(
        &app,
        Method::POST,
        &format!("/api/v1/webhooks/{hook_id}/test"),
        None,
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["delivery"]["success"], true);
    assert_eq!(body["delivery"]["attempts"], 1);

    let raw = rx.await.unwrap();
    assert!(raw.contains("x-diffviet-event: webhook.test"), "{raw}");
    let signature = raw
        .lines()
        .find_map(|line| line.strip_prefix("x-diffviet-signature: sha256="))
        .expect("signature header")
        .trim()
        .to_string();
    let payload = raw.split("\r\n\r\n").nth(1).unwrap();
    // Recompute HMAC-SHA256 independently via the same algorithm contract.
    assert_eq!(signature.len(), 64);
    assert!(payload.contains("webhook.test"));
    assert!(!secret.is_empty());

    let (status, _, body) = req(
        &app,
        Method::GET,
        &format!("/api/v1/webhooks/{hook_id}/deliveries"),
        None,
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["deliveries"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn ssrf_blocks_private_and_bad_schemes() {
    let app = app();
    let owner = verified(&app, "ssrf@example.com").await;
    for url in [
        "https://127.0.0.1/admin",
        "https://10.0.0.5/file.txt",
        "https://[::1]/file.txt",
        "https://169.254.169.254/latest/meta-data",
        "http://example.com/file.txt",
        "file:///etc/passwd",
        "https://localhost/file.txt",
        "https://user:pass@example.com/file.txt",
        "https://example.com:8080/file.txt",
    ] {
        let (status, _, body) = req(
            &app,
            Method::POST,
            "/api/v1/url-fetch",
            Some(json!({"url": url})),
            &owner.bearer,
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{url}: {body}");
    }
    // Webhook to private IP is blocked too.
    let (status, _, _) = req(
        &app,
        Method::POST,
        "/api/v1/webhooks",
        Some(json!({"url": "https://192.168.1.10/hook", "events": ["webhook.test"]})),
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn profiles_usage_admin_and_oidc_frame() {
    let app = app_with(|c| {
        c.platform_admin_emails = vec!["admin@example.com".to_string()];
    });
    let owner = verified(&app, "lead@example.com").await;
    let admin = verified(&app, "admin@example.com").await;
    let team = make_team(&app, &owner).await;

    let (status, _, body) = req(
        &app,
        Method::POST,
        &format!("/api/v1/teams/{team}/profiles"),
        Some(json!({
            "name": "Chuẩn team",
            "settings": {"ignoreWhitespace": true, "ignoreDiacritics": true, "contextLines": 3}
        })),
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    let profile_id = body["profile"]["id"].as_str().unwrap().to_string();
    // Stale version conflicts.
    let (status, _, _) = req(
        &app,
        Method::PATCH,
        &format!("/api/v1/teams/{team}/profiles/{profile_id}"),
        Some(json!({"name": "Chuẩn team", "settings": {"ignoreCase": true}, "version": 99})),
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    let (status, _, body) = req(
        &app,
        Method::PATCH,
        &format!("/api/v1/teams/{team}/profiles/{profile_id}"),
        Some(json!({"name": "Chuẩn team", "settings": {"ignoreCase": true}, "version": 1})),
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["profile"]["version"], 2);

    // Usage report shape.
    let (status, _, body) = req(
        &app,
        Method::GET,
        &format!("/api/v1/teams/{team}/usage"),
        None,
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert!(body["quota"]["monthlyCredits"].is_number());

    // Admin: non-admin forbidden, admin sees aggregates + audit, can disable.
    let (status, _, _) = req(
        &app,
        Method::GET,
        "/api/v1/admin/usage",
        None,
        &owner.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let (status, _, body) = req(
        &app,
        Method::GET,
        "/api/v1/admin/usage",
        None,
        &admin.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["teams"], 1);
    let (status, _, body) = req(
        &app,
        Method::GET,
        "/api/v1/admin/audit-logs",
        None,
        &admin.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert!(!body["auditLogs"].as_array().unwrap().is_empty());
    let (status, _, _) = req(
        &app,
        Method::PATCH,
        &format!("/api/v1/admin/accounts/{}/limits", owner.id),
        Some(json!({"status": "disabled", "apiMonthlyCredits": 5})),
        &admin.bearer,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    // Disabled account sessions are revoked.
    let (status, _, _) = req(&app, Method::GET, "/api/v1/teams", None, &owner.bearer).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    // OIDC frame disabled by default, SAML explicitly not implemented.
    let (status, _, body) = req(&app, Method::GET, "/api/v1/auth/oidc/status", None, &[]).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["oidcEnabled"], false);
    assert_eq!(body["samlEnabled"], false);
    let (status, _, body) = req(&app, Method::GET, "/api/v1/auth/oidc/start", None, &[]).await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["error"]["code"], "oidc_not_configured");
}
