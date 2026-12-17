//! PostgreSQL store tests, gated on TEST_DATABASE_URL. Without it the test
//! passes as a no-op (local dev without a database); CI provides Postgres
//! and the full migration + CRUD path runs.

use chrono::{Duration, Utc};
use diffviet_server::models::*;
use diffviet_server::store::{PgStore, Store};
use serde_json::json;
use uuid::Uuid;

#[tokio::test]
async fn pg_store_migration_and_crud() {
    let Ok(url) = std::env::var("TEST_DATABASE_URL") else {
        eprintln!("TEST_DATABASE_URL not set; skipping PostgreSQL store test");
        return;
    };
    if url.trim().is_empty() {
        eprintln!("TEST_DATABASE_URL empty; skipping PostgreSQL store test");
        return;
    }
    let store = PgStore::connect(&url).await.expect("connect + migrate");
    let now = Utc::now();
    let account_id = Uuid::new_v4();
    let email = format!("pg-test-{account_id}@example.com");

    let account = store
        .create_account(Account {
            id: account_id,
            email: email.clone(),
            password_hash: Some("$argon2id$test".to_string()),
            display_name: Some("PG Test".to_string()),
            locale: "vi".to_string(),
            email_verified: true,
            status: "active".to_string(),
            created_at: now,
            updated_at: now,
        })
        .await
        .expect("create account");
    assert_eq!(account.email, email);
    let fetched = store
        .get_account_by_email(&email)
        .await
        .expect("fetch account")
        .expect("account exists");
    assert_eq!(fetched.id, account_id);

    // Duplicate email maps to the stable conflict code.
    let duplicate = store
        .create_account(Account {
            id: Uuid::new_v4(),
            ..account.clone()
        })
        .await;
    assert_eq!(
        duplicate.expect_err("duplicate must fail").code,
        "email_already_registered"
    );

    // Settings version conflict.
    let settings = store
        .upsert_settings(account_id, json!({ "theme": "dark" }), None)
        .await
        .expect("create settings");
    assert_eq!(settings.version, 1);
    let updated = store
        .upsert_settings(account_id, json!({ "theme": "light" }), Some(1))
        .await
        .expect("update settings");
    assert_eq!(updated.version, 2);
    let conflict = store.upsert_settings(account_id, json!({}), Some(1)).await;
    assert_eq!(
        conflict.expect_err("stale version").code,
        "version_conflict"
    );

    // Share + atomic view counting + expiry cleanup.
    let share_id = format!("pg-share-{account_id}");
    store
        .create_share(Share {
            id: share_id.clone(),
            owner_id: account_id,
            encrypted_blob: b"encrypted".to_vec(),
            blob_format_version: 1,
            title: Some("pg".to_string()),
            password_hash: None,
            max_views: Some(1),
            view_count: 0,
            blob_cleared: false,
            expires_at: now + Duration::days(7),
            created_at: now,
            updated_at: now,
            workspace_id: None,
            visibility: "link".to_string(),
        })
        .await
        .expect("create share");
    let viewed = store
        .increment_share_view(&share_id, Utc::now())
        .await
        .expect("increment view")
        .expect("first view allowed");
    assert_eq!(viewed.view_count, 1);
    let blocked = store
        .increment_share_view(&share_id, Utc::now())
        .await
        .expect("increment view at limit");
    assert!(blocked.is_none(), "max_views must block the second view");

    // History + folder + version-checked update.
    let folder = store
        .create_folder(HistoryFolder {
            id: Uuid::new_v4(),
            owner_id: account_id,
            name: "PG".to_string(),
            created_at: now,
            updated_at: now,
        })
        .await
        .expect("create folder");
    let item = store
        .create_history(HistoryItem {
            id: Uuid::new_v4(),
            owner_id: account_id,
            encrypted_blob: b"history-blob".to_vec(),
            blob_format_version: 1,
            title: None,
            format_kind: "text".to_string(),
            folder_id: Some(folder.id),
            version: 1,
            created_at: now,
            updated_at: now,
        })
        .await
        .expect("create history");
    let mut renamed = item.clone();
    renamed.title = Some("renamed".to_string());
    renamed.updated_at = Utc::now();
    let updated = store
        .update_history(renamed, Some(1))
        .await
        .expect("update history")
        .expect("history exists");
    assert_eq!(updated.version, 2);

    // Billing event idempotency.
    let event = BillingEvent {
        id: Uuid::new_v4(),
        provider: "mock".to_string(),
        provider_event_id: format!("evt-{account_id}"),
        account_id: Some(account_id),
        event_kind: "subscription.updated".to_string(),
        processed_at: now,
    };
    assert!(store
        .record_billing_event(event.clone())
        .await
        .expect("first event"));
    let replay = BillingEvent {
        id: Uuid::new_v4(),
        ..event
    };
    assert!(!store
        .record_billing_event(replay)
        .await
        .expect("replay event"));

    // Cleanup deletes expired shares only.
    let counts = store
        .cleanup_expired(now + Duration::days(30))
        .await
        .expect("cleanup");
    assert!(counts.shares_deleted >= 1);

    // Cascade delete removes everything owned by the test account.
    assert!(store
        .delete_account(account_id)
        .await
        .expect("delete account"));
    assert!(store
        .get_account_by_id(account_id)
        .await
        .expect("fetch deleted")
        .is_none());
}
