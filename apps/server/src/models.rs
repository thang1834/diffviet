//! Domain entities. The server only ever stores client-encrypted blobs plus
//! minimal metadata; no plaintext diff content exists in any model.

use chrono::{DateTime, Utc};
use serde_json::Value;
use uuid::Uuid;

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct Account {
    pub id: Uuid,
    pub email: String,
    pub password_hash: Option<String>,
    pub display_name: Option<String>,
    pub locale: String,
    pub email_verified: bool,
    pub status: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct OAuthIdentity {
    pub id: Uuid,
    pub account_id: Uuid,
    pub provider: String,
    pub provider_subject: String,
    pub email: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct Session {
    pub id: Uuid,
    pub account_id: Uuid,
    pub family_id: Uuid,
    pub access_token_hash: String,
    pub refresh_token_hash: String,
    pub csrf_token_hash: String,
    pub access_expires_at: DateTime<Utc>,
    pub refresh_expires_at: DateTime<Utc>,
    pub revoked_at: Option<DateTime<Utc>>,
    pub refresh_used_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub last_seen_at: DateTime<Utc>,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct AuthToken {
    pub id: Uuid,
    pub account_id: Uuid,
    pub kind: String,
    pub token_hash: String,
    pub expires_at: DateTime<Utc>,
    pub used_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct AccountSettings {
    pub account_id: Uuid,
    pub settings: Value,
    pub version: i64,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct Share {
    pub id: String,
    pub owner_id: Uuid,
    pub encrypted_blob: Vec<u8>,
    pub blob_format_version: i32,
    pub title: Option<String>,
    pub password_hash: Option<String>,
    pub max_views: Option<i64>,
    pub view_count: i64,
    pub blob_cleared: bool,
    pub expires_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    /// Phase 4: owning team workspace, when the share belongs to a team.
    pub workspace_id: Option<Uuid>,
    /// Phase 4: `link` (anyone with link+password) or `team` (members/grants).
    pub visibility: String,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct ShareComment {
    pub id: Uuid,
    pub share_id: String,
    pub encrypted_body: Vec<u8>,
    pub line_side: String,
    pub line_number: i64,
    pub author_name: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct HistoryFolder {
    pub id: Uuid,
    pub owner_id: Uuid,
    pub name: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct HistoryItem {
    pub id: Uuid,
    pub owner_id: Uuid,
    pub encrypted_blob: Vec<u8>,
    pub blob_format_version: i32,
    pub title: Option<String>,
    pub format_kind: String,
    pub folder_id: Option<Uuid>,
    pub version: i64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct Subscription {
    pub id: Uuid,
    pub account_id: Uuid,
    pub plan: String,
    pub status: String,
    pub current_period_end: Option<DateTime<Utc>>,
    pub provider: Option<String>,
    pub provider_ref: Option<String>,
    pub cancel_at_period_end: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct CheckoutSession {
    pub id: Uuid,
    pub account_id: Uuid,
    pub plan: String,
    pub provider: String,
    pub status: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    /// Amount in minor units (VND: dong) from billing price config.
    pub amount: Option<i64>,
    pub currency: Option<String>,
    /// Provider checkout/transaction id (Stripe cs_.., Paddle txn_..).
    pub provider_ref: Option<String>,
    pub checkout_url: Option<String>,
    /// VietQR unique reconciliation content (transfer description).
    pub payment_ref: Option<String>,
    pub expires_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct BillingReceipt {
    pub id: Uuid,
    pub account_id: Uuid,
    pub checkout_id: Option<Uuid>,
    pub plan: String,
    pub provider: String,
    /// From configured price at checkout time; seed prices are assumed,
    /// not final (see pricing doc).
    pub amount: Option<i64>,
    pub currency: Option<String>,
    pub status: String,
    pub created_at: DateTime<Utc>,
    /// Provider invoice/transaction id; unique per provider when present
    /// so renewal webhooks cannot double-issue receipts.
    pub provider_ref: Option<String>,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct BillingEvent {
    pub id: Uuid,
    pub provider: String,
    pub provider_event_id: String,
    pub account_id: Option<Uuid>,
    pub event_kind: String,
    pub processed_at: DateTime<Utc>,
}
