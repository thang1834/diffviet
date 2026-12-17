//! Persistence seam: one `Store` trait, an in-memory implementation for
//! dev/tests without a database, and a real PostgreSQL implementation via
//! sqlx. Handlers never contain SQL; both implementations honour the same
//! ownership, version-conflict and idempotency semantics.

use std::collections::HashMap;
use std::sync::Mutex;

use chrono::{DateTime, Utc};
use serde_json::Value;
use uuid::Uuid;

use crate::error::{ApiError, ApiResult};
use crate::mailer::BoxFuture;
use crate::models::*;

#[derive(Debug, Default, Clone, Copy)]
pub struct CleanupCounts {
    pub shares_deleted: u64,
    pub sessions_deleted: u64,
    pub auth_tokens_deleted: u64,
}

pub trait Store: Send + Sync {
    fn create_account<'a>(&'a self, account: Account) -> BoxFuture<'a, ApiResult<Account>>;
    fn get_account_by_email<'a>(
        &'a self,
        email: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<Account>>>;
    fn get_account_by_id<'a>(&'a self, id: Uuid) -> BoxFuture<'a, ApiResult<Option<Account>>>;
    fn update_account<'a>(&'a self, account: Account) -> BoxFuture<'a, ApiResult<Account>>;
    fn delete_account<'a>(&'a self, id: Uuid) -> BoxFuture<'a, ApiResult<bool>>;

    fn get_oauth_identity<'a>(
        &'a self,
        provider: &'a str,
        subject: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<OAuthIdentity>>>;
    fn create_oauth_identity<'a>(
        &'a self,
        identity: OAuthIdentity,
    ) -> BoxFuture<'a, ApiResult<OAuthIdentity>>;

    fn create_session<'a>(&'a self, session: Session) -> BoxFuture<'a, ApiResult<Session>>;
    fn get_session_by_access_hash<'a>(
        &'a self,
        hash: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<Session>>>;
    fn get_session_by_refresh_hash<'a>(
        &'a self,
        hash: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<Session>>>;
    fn update_session<'a>(&'a self, session: Session) -> BoxFuture<'a, ApiResult<()>>;
    fn revoke_session_family<'a>(
        &'a self,
        family_id: Uuid,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<()>>;
    fn revoke_all_sessions<'a>(
        &'a self,
        account_id: Uuid,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<()>>;

    fn create_auth_token<'a>(&'a self, token: AuthToken) -> BoxFuture<'a, ApiResult<()>>;
    /// Atomically mark a token used and return it; `None` when the token is
    /// unknown, already used, or expired.
    fn consume_auth_token<'a>(
        &'a self,
        kind: &'a str,
        token_hash: &'a str,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<Option<AuthToken>>>;

    fn get_settings<'a>(
        &'a self,
        account_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<AccountSettings>>>;
    fn upsert_settings<'a>(
        &'a self,
        account_id: Uuid,
        settings: Value,
        expected_version: Option<i64>,
    ) -> BoxFuture<'a, ApiResult<AccountSettings>>;

    fn create_share<'a>(&'a self, share: Share) -> BoxFuture<'a, ApiResult<Share>>;
    fn get_share<'a>(&'a self, id: &'a str) -> BoxFuture<'a, ApiResult<Option<Share>>>;
    fn list_shares<'a>(&'a self, owner_id: Uuid) -> BoxFuture<'a, ApiResult<Vec<Share>>>;
    fn update_share<'a>(&'a self, share: Share) -> BoxFuture<'a, ApiResult<Share>>;
    fn delete_share<'a>(&'a self, id: &'a str, owner_id: Uuid) -> BoxFuture<'a, ApiResult<bool>>;
    fn count_active_shares<'a>(
        &'a self,
        owner_id: Uuid,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<i64>>;
    /// Increment the view counter only when the share is still viewable
    /// (not expired, blob present, under max_views). Returns the updated row.
    fn increment_share_view<'a>(
        &'a self,
        id: &'a str,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<Option<Share>>>;
    fn clear_share_blob<'a>(&'a self, id: &'a str) -> BoxFuture<'a, ApiResult<()>>;

    fn create_comment<'a>(
        &'a self,
        comment: ShareComment,
    ) -> BoxFuture<'a, ApiResult<ShareComment>>;
    fn list_comments<'a>(
        &'a self,
        share_id: &'a str,
    ) -> BoxFuture<'a, ApiResult<Vec<ShareComment>>>;
    fn delete_comment<'a>(
        &'a self,
        share_id: &'a str,
        comment_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<bool>>;

    fn create_folder<'a>(
        &'a self,
        folder: HistoryFolder,
    ) -> BoxFuture<'a, ApiResult<HistoryFolder>>;
    fn list_folders<'a>(&'a self, owner_id: Uuid) -> BoxFuture<'a, ApiResult<Vec<HistoryFolder>>>;
    fn get_folder<'a>(
        &'a self,
        id: Uuid,
        owner_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<HistoryFolder>>>;
    fn delete_folder<'a>(&'a self, id: Uuid, owner_id: Uuid) -> BoxFuture<'a, ApiResult<bool>>;

    fn create_history<'a>(&'a self, item: HistoryItem) -> BoxFuture<'a, ApiResult<HistoryItem>>;
    fn list_history<'a>(&'a self, owner_id: Uuid) -> BoxFuture<'a, ApiResult<Vec<HistoryItem>>>;
    fn get_history<'a>(
        &'a self,
        id: Uuid,
        owner_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<HistoryItem>>>;
    fn update_history<'a>(
        &'a self,
        item: HistoryItem,
        expected_version: Option<i64>,
    ) -> BoxFuture<'a, ApiResult<Option<HistoryItem>>>;
    fn delete_history<'a>(&'a self, id: Uuid, owner_id: Uuid) -> BoxFuture<'a, ApiResult<bool>>;
    fn count_history<'a>(&'a self, owner_id: Uuid) -> BoxFuture<'a, ApiResult<i64>>;

    fn get_subscription<'a>(
        &'a self,
        account_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<Subscription>>>;
    fn upsert_subscription<'a>(
        &'a self,
        subscription: Subscription,
    ) -> BoxFuture<'a, ApiResult<Subscription>>;
    fn create_checkout<'a>(
        &'a self,
        checkout: CheckoutSession,
    ) -> BoxFuture<'a, ApiResult<CheckoutSession>>;
    fn get_checkout<'a>(
        &'a self,
        id: Uuid,
        owner_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<CheckoutSession>>>;
    fn update_checkout<'a>(
        &'a self,
        checkout: CheckoutSession,
    ) -> BoxFuture<'a, ApiResult<CheckoutSession>>;
    fn create_receipt<'a>(
        &'a self,
        receipt: BillingReceipt,
    ) -> BoxFuture<'a, ApiResult<BillingReceipt>>;
    fn list_receipts<'a>(&'a self, owner_id: Uuid)
        -> BoxFuture<'a, ApiResult<Vec<BillingReceipt>>>;
    fn get_receipt_by_checkout<'a>(
        &'a self,
        checkout_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<BillingReceipt>>>;
    fn get_checkout_by_id<'a>(
        &'a self,
        id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<CheckoutSession>>>;
    fn get_checkout_by_provider_ref<'a>(
        &'a self,
        provider: &'a str,
        provider_ref: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<CheckoutSession>>>;
    fn get_checkout_by_payment_ref<'a>(
        &'a self,
        payment_ref: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<CheckoutSession>>>;
    fn get_subscription_by_provider_ref<'a>(
        &'a self,
        provider: &'a str,
        provider_ref: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<Subscription>>>;
    fn get_receipt_by_provider_ref<'a>(
        &'a self,
        provider: &'a str,
        provider_ref: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<BillingReceipt>>>;
    /// Returns true when the event was newly recorded, false for a replay.
    fn record_billing_event<'a>(&'a self, event: BillingEvent) -> BoxFuture<'a, ApiResult<bool>>;

    fn cleanup_expired<'a>(&'a self, now: DateTime<Utc>)
        -> BoxFuture<'a, ApiResult<CleanupCounts>>;

    // Phase 4 generic JSON records. `kind` is an allowlisted table name
    // (teams, team_members, ...); handlers own the domain rules and never
    // store plaintext diff content in these records.
    fn p4_put<'a>(
        &'a self,
        kind: &'a str,
        id: &'a str,
        data: Value,
    ) -> BoxFuture<'a, ApiResult<Value>>;
    fn p4_get<'a>(&'a self, kind: &'a str, id: &'a str) -> BoxFuture<'a, ApiResult<Option<Value>>>;
    fn p4_list<'a>(&'a self, kind: &'a str) -> BoxFuture<'a, ApiResult<Vec<Value>>>;
    fn p4_delete<'a>(&'a self, kind: &'a str, id: &'a str) -> BoxFuture<'a, ApiResult<bool>>;
    fn list_accounts<'a>(&'a self) -> BoxFuture<'a, ApiResult<Vec<Account>>>;
    fn list_all_shares<'a>(&'a self) -> BoxFuture<'a, ApiResult<Vec<Share>>>;
}

pub const P4_KINDS: &[&str] = &[
    "teams",
    "team_members",
    "team_invitations",
    "api_keys",
    "webhooks",
    "webhook_deliveries",
    "share_grants",
    "comparison_profiles",
    "usage_records",
    "audit_logs",
    "oidc_states",
    "account_limits",
];
pub fn p4_table(kind: &str) -> ApiResult<&'static str> {
    P4_KINDS
        .iter()
        .copied()
        .find(|k| *k == kind)
        .ok_or_else(ApiError::internal)
}

fn version_conflict() -> ApiError {
    ApiError::conflict(
        "version_conflict",
        "The resource was changed by another request. Reload and retry.",
    )
}

fn email_taken() -> ApiError {
    ApiError::conflict(
        "email_already_registered",
        "An account with this email already exists.",
    )
}

// ---- in-memory implementation -------------------------------------------

#[derive(Default)]
struct MemoryInner {
    accounts: HashMap<Uuid, Account>,
    oauth_identities: Vec<OAuthIdentity>,
    sessions: HashMap<Uuid, Session>,
    auth_tokens: Vec<AuthToken>,
    settings: HashMap<Uuid, AccountSettings>,
    shares: HashMap<String, Share>,
    comments: Vec<ShareComment>,
    folders: HashMap<Uuid, HistoryFolder>,
    history: HashMap<Uuid, HistoryItem>,
    subscriptions: HashMap<Uuid, Subscription>,
    checkouts: HashMap<Uuid, CheckoutSession>,
    receipts: Vec<BillingReceipt>,
    billing_events: Vec<BillingEvent>,
    p4: HashMap<(String, String), Value>,
}

#[derive(Default)]
pub struct InMemoryStore {
    inner: Mutex<MemoryInner>,
}

impl InMemoryStore {
    pub fn new() -> Self {
        InMemoryStore {
            inner: Mutex::new(MemoryInner::default()),
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, MemoryInner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }
}

impl Store for InMemoryStore {
    fn create_account<'a>(&'a self, account: Account) -> BoxFuture<'a, ApiResult<Account>> {
        Box::pin(async move {
            let mut inner = self.lock();
            if inner.accounts.values().any(|a| a.email == account.email) {
                return Err(email_taken());
            }
            inner.accounts.insert(account.id, account.clone());
            Ok(account)
        })
    }
    fn get_account_by_email<'a>(
        &'a self,
        email: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<Account>>> {
        Box::pin(async move {
            Ok(self
                .lock()
                .accounts
                .values()
                .find(|a| a.email == email)
                .cloned())
        })
    }
    fn get_account_by_id<'a>(&'a self, id: Uuid) -> BoxFuture<'a, ApiResult<Option<Account>>> {
        Box::pin(async move { Ok(self.lock().accounts.get(&id).cloned()) })
    }
    fn update_account<'a>(&'a self, account: Account) -> BoxFuture<'a, ApiResult<Account>> {
        Box::pin(async move {
            let mut inner = self.lock();
            inner.accounts.insert(account.id, account.clone());
            Ok(account)
        })
    }
    fn delete_account<'a>(&'a self, id: Uuid) -> BoxFuture<'a, ApiResult<bool>> {
        Box::pin(async move {
            let mut inner = self.lock();
            let existed = inner.accounts.remove(&id).is_some();
            inner.oauth_identities.retain(|i| i.account_id != id);
            inner.sessions.retain(|_, s| s.account_id != id);
            inner.auth_tokens.retain(|t| t.account_id != id);
            inner.settings.remove(&id);
            let share_ids: Vec<String> = inner
                .shares
                .values()
                .filter(|s| s.owner_id == id)
                .map(|s| s.id.clone())
                .collect();
            inner.shares.retain(|_, s| s.owner_id != id);
            inner.comments.retain(|c| !share_ids.contains(&c.share_id));
            inner.folders.retain(|_, f| f.owner_id != id);
            inner.history.retain(|_, h| h.owner_id != id);
            inner.subscriptions.remove(&id);
            inner.checkouts.retain(|_, c| c.account_id != id);
            inner.receipts.retain(|r| r.account_id != id);
            Ok(existed)
        })
    }
    fn get_oauth_identity<'a>(
        &'a self,
        provider: &'a str,
        subject: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<OAuthIdentity>>> {
        Box::pin(async move {
            Ok(self
                .lock()
                .oauth_identities
                .iter()
                .find(|i| i.provider == provider && i.provider_subject == subject)
                .cloned())
        })
    }
    fn create_oauth_identity<'a>(
        &'a self,
        identity: OAuthIdentity,
    ) -> BoxFuture<'a, ApiResult<OAuthIdentity>> {
        Box::pin(async move {
            self.lock().oauth_identities.push(identity.clone());
            Ok(identity)
        })
    }
    fn create_session<'a>(&'a self, session: Session) -> BoxFuture<'a, ApiResult<Session>> {
        Box::pin(async move {
            self.lock().sessions.insert(session.id, session.clone());
            Ok(session)
        })
    }
    fn get_session_by_access_hash<'a>(
        &'a self,
        hash: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<Session>>> {
        Box::pin(async move {
            Ok(self
                .lock()
                .sessions
                .values()
                .find(|s| s.access_token_hash == hash)
                .cloned())
        })
    }
    fn get_session_by_refresh_hash<'a>(
        &'a self,
        hash: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<Session>>> {
        Box::pin(async move {
            Ok(self
                .lock()
                .sessions
                .values()
                .find(|s| s.refresh_token_hash == hash)
                .cloned())
        })
    }
    fn update_session<'a>(&'a self, session: Session) -> BoxFuture<'a, ApiResult<()>> {
        Box::pin(async move {
            self.lock().sessions.insert(session.id, session);
            Ok(())
        })
    }
    fn revoke_session_family<'a>(
        &'a self,
        family_id: Uuid,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<()>> {
        Box::pin(async move {
            for session in self.lock().sessions.values_mut() {
                if session.family_id == family_id && session.revoked_at.is_none() {
                    session.revoked_at = Some(now);
                }
            }
            Ok(())
        })
    }
    fn revoke_all_sessions<'a>(
        &'a self,
        account_id: Uuid,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<()>> {
        Box::pin(async move {
            for session in self.lock().sessions.values_mut() {
                if session.account_id == account_id && session.revoked_at.is_none() {
                    session.revoked_at = Some(now);
                }
            }
            Ok(())
        })
    }
    fn create_auth_token<'a>(&'a self, token: AuthToken) -> BoxFuture<'a, ApiResult<()>> {
        Box::pin(async move {
            self.lock().auth_tokens.push(token);
            Ok(())
        })
    }
    fn consume_auth_token<'a>(
        &'a self,
        kind: &'a str,
        token_hash: &'a str,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<Option<AuthToken>>> {
        Box::pin(async move {
            let mut inner = self.lock();
            let found = inner.auth_tokens.iter_mut().find(|t| {
                t.kind == kind
                    && t.token_hash == token_hash
                    && t.used_at.is_none()
                    && t.expires_at > now
            });
            match found {
                Some(token) => {
                    token.used_at = Some(now);
                    Ok(Some(token.clone()))
                }
                None => Ok(None),
            }
        })
    }
    fn get_settings<'a>(
        &'a self,
        account_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<AccountSettings>>> {
        Box::pin(async move { Ok(self.lock().settings.get(&account_id).cloned()) })
    }
    fn upsert_settings<'a>(
        &'a self,
        account_id: Uuid,
        settings: Value,
        expected_version: Option<i64>,
    ) -> BoxFuture<'a, ApiResult<AccountSettings>> {
        Box::pin(async move {
            let mut inner = self.lock();
            match inner.settings.get(&account_id).cloned() {
                Some(existing) => {
                    if let Some(expected) = expected_version {
                        if expected != existing.version {
                            return Err(version_conflict());
                        }
                    }
                    let updated = AccountSettings {
                        account_id,
                        settings,
                        version: existing.version + 1,
                        updated_at: Utc::now(),
                    };
                    inner.settings.insert(account_id, updated.clone());
                    Ok(updated)
                }
                None => {
                    if expected_version.is_some() {
                        return Err(version_conflict());
                    }
                    let created = AccountSettings {
                        account_id,
                        settings,
                        version: 1,
                        updated_at: Utc::now(),
                    };
                    inner.settings.insert(account_id, created.clone());
                    Ok(created)
                }
            }
        })
    }
    fn create_share<'a>(&'a self, share: Share) -> BoxFuture<'a, ApiResult<Share>> {
        Box::pin(async move {
            self.lock().shares.insert(share.id.clone(), share.clone());
            Ok(share)
        })
    }
    fn get_share<'a>(&'a self, id: &'a str) -> BoxFuture<'a, ApiResult<Option<Share>>> {
        Box::pin(async move { Ok(self.lock().shares.get(id).cloned()) })
    }
    fn list_shares<'a>(&'a self, owner_id: Uuid) -> BoxFuture<'a, ApiResult<Vec<Share>>> {
        Box::pin(async move {
            let mut shares: Vec<Share> = self
                .lock()
                .shares
                .values()
                .filter(|s| s.owner_id == owner_id)
                .cloned()
                .collect();
            shares.sort_by_key(|s| std::cmp::Reverse(s.created_at));
            Ok(shares)
        })
    }
    fn update_share<'a>(&'a self, share: Share) -> BoxFuture<'a, ApiResult<Share>> {
        Box::pin(async move {
            let mut inner = self.lock();
            // Preserve the live view counter; handlers edit metadata only.
            let mut share = share;
            if let Some(existing) = inner.shares.get(&share.id) {
                share.view_count = existing.view_count;
                share.encrypted_blob = existing.encrypted_blob.clone();
                share.blob_cleared = existing.blob_cleared;
            }
            inner.shares.insert(share.id.clone(), share.clone());
            Ok(share)
        })
    }
    fn delete_share<'a>(&'a self, id: &'a str, owner_id: Uuid) -> BoxFuture<'a, ApiResult<bool>> {
        Box::pin(async move {
            let mut inner = self.lock();
            let owned = inner
                .shares
                .get(id)
                .map(|s| s.owner_id == owner_id)
                .unwrap_or(false);
            if owned {
                inner.shares.remove(id);
                inner.comments.retain(|c| c.share_id != id);
            }
            Ok(owned)
        })
    }
    fn count_active_shares<'a>(
        &'a self,
        owner_id: Uuid,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<i64>> {
        Box::pin(async move {
            Ok(self
                .lock()
                .shares
                .values()
                .filter(|s| s.owner_id == owner_id && s.expires_at > now && !s.blob_cleared)
                .count() as i64)
        })
    }
    fn increment_share_view<'a>(
        &'a self,
        id: &'a str,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<Option<Share>>> {
        Box::pin(async move {
            let mut inner = self.lock();
            match inner.shares.get_mut(id) {
                Some(share)
                    if share.expires_at > now
                        && !share.blob_cleared
                        && share
                            .max_views
                            .map(|max| share.view_count < max)
                            .unwrap_or(true) =>
                {
                    share.view_count += 1;
                    Ok(Some(share.clone()))
                }
                _ => Ok(None),
            }
        })
    }
    fn clear_share_blob<'a>(&'a self, id: &'a str) -> BoxFuture<'a, ApiResult<()>> {
        Box::pin(async move {
            if let Some(share) = self.lock().shares.get_mut(id) {
                share.encrypted_blob = Vec::new();
                share.blob_cleared = true;
            }
            Ok(())
        })
    }
    fn create_comment<'a>(
        &'a self,
        comment: ShareComment,
    ) -> BoxFuture<'a, ApiResult<ShareComment>> {
        Box::pin(async move {
            self.lock().comments.push(comment.clone());
            Ok(comment)
        })
    }
    fn list_comments<'a>(
        &'a self,
        share_id: &'a str,
    ) -> BoxFuture<'a, ApiResult<Vec<ShareComment>>> {
        Box::pin(async move {
            let mut comments: Vec<ShareComment> = self
                .lock()
                .comments
                .iter()
                .filter(|c| c.share_id == share_id)
                .cloned()
                .collect();
            comments.sort_by_key(|c| c.created_at);
            Ok(comments)
        })
    }
    fn delete_comment<'a>(
        &'a self,
        share_id: &'a str,
        comment_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<bool>> {
        Box::pin(async move {
            let mut inner = self.lock();
            let before = inner.comments.len();
            inner
                .comments
                .retain(|c| !(c.share_id == share_id && c.id == comment_id));
            Ok(inner.comments.len() != before)
        })
    }
    fn create_folder<'a>(
        &'a self,
        folder: HistoryFolder,
    ) -> BoxFuture<'a, ApiResult<HistoryFolder>> {
        Box::pin(async move {
            self.lock().folders.insert(folder.id, folder.clone());
            Ok(folder)
        })
    }
    fn list_folders<'a>(&'a self, owner_id: Uuid) -> BoxFuture<'a, ApiResult<Vec<HistoryFolder>>> {
        Box::pin(async move {
            let mut folders: Vec<HistoryFolder> = self
                .lock()
                .folders
                .values()
                .filter(|f| f.owner_id == owner_id)
                .cloned()
                .collect();
            folders.sort_by_key(|f| f.created_at);
            Ok(folders)
        })
    }
    fn get_folder<'a>(
        &'a self,
        id: Uuid,
        owner_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<HistoryFolder>>> {
        Box::pin(async move {
            Ok(self
                .lock()
                .folders
                .get(&id)
                .filter(|f| f.owner_id == owner_id)
                .cloned())
        })
    }
    fn delete_folder<'a>(&'a self, id: Uuid, owner_id: Uuid) -> BoxFuture<'a, ApiResult<bool>> {
        Box::pin(async move {
            let mut inner = self.lock();
            let owned = inner
                .folders
                .get(&id)
                .map(|f| f.owner_id == owner_id)
                .unwrap_or(false);
            if owned {
                inner.folders.remove(&id);
                for item in inner.history.values_mut() {
                    if item.folder_id == Some(id) {
                        item.folder_id = None;
                    }
                }
            }
            Ok(owned)
        })
    }
    fn create_history<'a>(&'a self, item: HistoryItem) -> BoxFuture<'a, ApiResult<HistoryItem>> {
        Box::pin(async move {
            self.lock().history.insert(item.id, item.clone());
            Ok(item)
        })
    }
    fn list_history<'a>(&'a self, owner_id: Uuid) -> BoxFuture<'a, ApiResult<Vec<HistoryItem>>> {
        Box::pin(async move {
            let mut items: Vec<HistoryItem> = self
                .lock()
                .history
                .values()
                .filter(|h| h.owner_id == owner_id)
                .cloned()
                .collect();
            items.sort_by_key(|h| std::cmp::Reverse(h.created_at));
            Ok(items)
        })
    }
    fn get_history<'a>(
        &'a self,
        id: Uuid,
        owner_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<HistoryItem>>> {
        Box::pin(async move {
            Ok(self
                .lock()
                .history
                .get(&id)
                .filter(|h| h.owner_id == owner_id)
                .cloned())
        })
    }
    fn update_history<'a>(
        &'a self,
        item: HistoryItem,
        expected_version: Option<i64>,
    ) -> BoxFuture<'a, ApiResult<Option<HistoryItem>>> {
        Box::pin(async move {
            let mut inner = self.lock();
            let Some(existing) = inner
                .history
                .get(&item.id)
                .filter(|h| h.owner_id == item.owner_id)
                .cloned()
            else {
                return Ok(None);
            };
            if let Some(expected) = expected_version {
                if expected != existing.version {
                    return Err(version_conflict());
                }
            }
            let mut updated = item;
            updated.version = existing.version + 1;
            updated.created_at = existing.created_at;
            inner.history.insert(updated.id, updated.clone());
            Ok(Some(updated))
        })
    }
    fn delete_history<'a>(&'a self, id: Uuid, owner_id: Uuid) -> BoxFuture<'a, ApiResult<bool>> {
        Box::pin(async move {
            let mut inner = self.lock();
            let owned = inner
                .history
                .get(&id)
                .map(|h| h.owner_id == owner_id)
                .unwrap_or(false);
            if owned {
                inner.history.remove(&id);
            }
            Ok(owned)
        })
    }
    fn count_history<'a>(&'a self, owner_id: Uuid) -> BoxFuture<'a, ApiResult<i64>> {
        Box::pin(async move {
            Ok(self
                .lock()
                .history
                .values()
                .filter(|h| h.owner_id == owner_id)
                .count() as i64)
        })
    }
    fn get_subscription<'a>(
        &'a self,
        account_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<Subscription>>> {
        Box::pin(async move { Ok(self.lock().subscriptions.get(&account_id).cloned()) })
    }
    fn upsert_subscription<'a>(
        &'a self,
        subscription: Subscription,
    ) -> BoxFuture<'a, ApiResult<Subscription>> {
        Box::pin(async move {
            let mut inner = self.lock();
            let mut subscription = subscription;
            if let Some(existing) = inner.subscriptions.get(&subscription.account_id) {
                subscription.id = existing.id;
                subscription.created_at = existing.created_at;
            }
            inner
                .subscriptions
                .insert(subscription.account_id, subscription.clone());
            Ok(subscription)
        })
    }
    fn create_checkout<'a>(
        &'a self,
        checkout: CheckoutSession,
    ) -> BoxFuture<'a, ApiResult<CheckoutSession>> {
        Box::pin(async move {
            self.lock().checkouts.insert(checkout.id, checkout.clone());
            Ok(checkout)
        })
    }
    fn get_checkout<'a>(
        &'a self,
        id: Uuid,
        owner_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<CheckoutSession>>> {
        Box::pin(async move {
            Ok(self
                .lock()
                .checkouts
                .get(&id)
                .filter(|c| c.account_id == owner_id)
                .cloned())
        })
    }
    fn update_checkout<'a>(
        &'a self,
        checkout: CheckoutSession,
    ) -> BoxFuture<'a, ApiResult<CheckoutSession>> {
        Box::pin(async move {
            self.lock().checkouts.insert(checkout.id, checkout.clone());
            Ok(checkout)
        })
    }
    fn create_receipt<'a>(
        &'a self,
        receipt: BillingReceipt,
    ) -> BoxFuture<'a, ApiResult<BillingReceipt>> {
        Box::pin(async move {
            self.lock().receipts.push(receipt.clone());
            Ok(receipt)
        })
    }
    fn list_receipts<'a>(
        &'a self,
        owner_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Vec<BillingReceipt>>> {
        Box::pin(async move {
            let mut receipts: Vec<BillingReceipt> = self
                .lock()
                .receipts
                .iter()
                .filter(|r| r.account_id == owner_id)
                .cloned()
                .collect();
            receipts.sort_by_key(|r| std::cmp::Reverse(r.created_at));
            Ok(receipts)
        })
    }
    fn get_receipt_by_checkout<'a>(
        &'a self,
        checkout_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<BillingReceipt>>> {
        Box::pin(async move {
            Ok(self
                .lock()
                .receipts
                .iter()
                .find(|r| r.checkout_id == Some(checkout_id))
                .cloned())
        })
    }
    fn get_checkout_by_id<'a>(
        &'a self,
        id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<CheckoutSession>>> {
        Box::pin(async move { Ok(self.lock().checkouts.get(&id).cloned()) })
    }
    fn get_checkout_by_provider_ref<'a>(
        &'a self,
        provider: &'a str,
        provider_ref: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<CheckoutSession>>> {
        Box::pin(async move {
            Ok(self
                .lock()
                .checkouts
                .values()
                .find(|c| c.provider == provider && c.provider_ref.as_deref() == Some(provider_ref))
                .cloned())
        })
    }
    fn get_checkout_by_payment_ref<'a>(
        &'a self,
        payment_ref: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<CheckoutSession>>> {
        Box::pin(async move {
            Ok(self
                .lock()
                .checkouts
                .values()
                .find(|c| c.payment_ref.as_deref() == Some(payment_ref))
                .cloned())
        })
    }
    fn get_subscription_by_provider_ref<'a>(
        &'a self,
        provider: &'a str,
        provider_ref: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<Subscription>>> {
        Box::pin(async move {
            Ok(self
                .lock()
                .subscriptions
                .values()
                .find(|sub| {
                    sub.provider.as_deref() == Some(provider)
                        && sub.provider_ref.as_deref() == Some(provider_ref)
                })
                .cloned())
        })
    }
    fn get_receipt_by_provider_ref<'a>(
        &'a self,
        provider: &'a str,
        provider_ref: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<BillingReceipt>>> {
        Box::pin(async move {
            Ok(self
                .lock()
                .receipts
                .iter()
                .find(|r| r.provider == provider && r.provider_ref.as_deref() == Some(provider_ref))
                .cloned())
        })
    }
    fn record_billing_event<'a>(&'a self, event: BillingEvent) -> BoxFuture<'a, ApiResult<bool>> {
        Box::pin(async move {
            let mut inner = self.lock();
            if inner.billing_events.iter().any(|e| {
                e.provider == event.provider && e.provider_event_id == event.provider_event_id
            }) {
                return Ok(false);
            }
            inner.billing_events.push(event);
            Ok(true)
        })
    }
    fn cleanup_expired<'a>(
        &'a self,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<CleanupCounts>> {
        Box::pin(async move {
            let mut inner = self.lock();
            let expired_shares: Vec<String> = inner
                .shares
                .values()
                .filter(|s| s.expires_at <= now)
                .map(|s| s.id.clone())
                .collect();
            let shares_deleted = expired_shares.len() as u64;
            inner.shares.retain(|_, s| s.expires_at > now);
            inner
                .comments
                .retain(|c| !expired_shares.contains(&c.share_id));
            let before_sessions = inner.sessions.len();
            inner.sessions.retain(|_, s| s.refresh_expires_at > now);
            let sessions_deleted = (before_sessions - inner.sessions.len()) as u64;
            let before_tokens = inner.auth_tokens.len();
            inner.auth_tokens.retain(|t| t.expires_at > now);
            let auth_tokens_deleted = (before_tokens - inner.auth_tokens.len()) as u64;
            Ok(CleanupCounts {
                shares_deleted,
                sessions_deleted,
                auth_tokens_deleted,
            })
        })
    }
    fn p4_put<'a>(
        &'a self,
        kind: &'a str,
        id: &'a str,
        data: Value,
    ) -> BoxFuture<'a, ApiResult<Value>> {
        Box::pin(async move {
            p4_table(kind)?;
            self.lock()
                .p4
                .insert((kind.to_string(), id.to_string()), data.clone());
            Ok(data)
        })
    }
    fn p4_get<'a>(&'a self, kind: &'a str, id: &'a str) -> BoxFuture<'a, ApiResult<Option<Value>>> {
        Box::pin(async move {
            p4_table(kind)?;
            Ok(self
                .lock()
                .p4
                .get(&(kind.to_string(), id.to_string()))
                .cloned())
        })
    }
    fn p4_list<'a>(&'a self, kind: &'a str) -> BoxFuture<'a, ApiResult<Vec<Value>>> {
        Box::pin(async move {
            p4_table(kind)?;
            Ok(self
                .lock()
                .p4
                .iter()
                .filter(|((k, _), _)| k == kind)
                .map(|(_, v)| v.clone())
                .collect())
        })
    }
    fn p4_delete<'a>(&'a self, kind: &'a str, id: &'a str) -> BoxFuture<'a, ApiResult<bool>> {
        Box::pin(async move {
            p4_table(kind)?;
            Ok(self
                .lock()
                .p4
                .remove(&(kind.to_string(), id.to_string()))
                .is_some())
        })
    }
    fn list_accounts<'a>(&'a self) -> BoxFuture<'a, ApiResult<Vec<Account>>> {
        Box::pin(async move {
            let mut v: Vec<_> = self.lock().accounts.values().cloned().collect();
            v.sort_by_key(|a| a.created_at);
            Ok(v)
        })
    }
    fn list_all_shares<'a>(&'a self) -> BoxFuture<'a, ApiResult<Vec<Share>>> {
        Box::pin(async move { Ok(self.lock().shares.values().cloned().collect()) })
    }
}

// ---- PostgreSQL implementation ------------------------------------------

pub struct PgStore {
    pool: sqlx::PgPool,
}

impl PgStore {
    pub async fn connect(database_url: &str) -> ApiResult<Self> {
        let pool = sqlx::postgres::PgPoolOptions::new()
            .max_connections(5)
            .connect(database_url)
            .await?;
        sqlx::migrate!("./migrations")
            .run(&pool)
            .await
            .map_err(|err| {
                tracing::error!(error = %err, "database migration failed");
                ApiError::internal()
            })?;
        Ok(PgStore { pool })
    }

    pub fn pool(&self) -> &sqlx::PgPool {
        &self.pool
    }
}

const ACCOUNT_COLS: &str =
    "id, email, password_hash, display_name, locale, email_verified, status, created_at, updated_at";
const SESSION_COLS: &str = "id, account_id, family_id, access_token_hash, refresh_token_hash, \
    csrf_token_hash, access_expires_at, refresh_expires_at, revoked_at, refresh_used_at, \
    created_at, last_seen_at";
const SHARE_COLS: &str = "id, owner_id, encrypted_blob, blob_format_version, title, \
    password_hash, max_views, view_count, blob_cleared, expires_at, created_at, updated_at, \
    workspace_id, visibility";
const HISTORY_COLS: &str = "id, owner_id, encrypted_blob, blob_format_version, title, \
    format_kind, folder_id, version, created_at, updated_at";
const SUBSCRIPTION_COLS: &str = "id, account_id, plan, status, current_period_end, provider, \
    provider_ref, cancel_at_period_end, created_at, updated_at";
const CHECKOUT_COLS: &str = "id, account_id, plan, provider, status, created_at, updated_at, \
    amount, currency, provider_ref, checkout_url, payment_ref, expires_at";
const RECEIPT_COLS: &str = "id, account_id, checkout_id, plan, provider, amount, currency, \
    status, created_at, provider_ref";

impl Store for PgStore {
    fn create_account<'a>(&'a self, account: Account) -> BoxFuture<'a, ApiResult<Account>> {
        Box::pin(async move {
            let sql = format!(
                "INSERT INTO accounts ({ACCOUNT_COLS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING {ACCOUNT_COLS}"
            );
            sqlx::query_as::<_, Account>(sqlx::AssertSqlSafe(sql.as_str()))
                .bind(account.id)
                .bind(&account.email)
                .bind(&account.password_hash)
                .bind(&account.display_name)
                .bind(&account.locale)
                .bind(account.email_verified)
                .bind(&account.status)
                .bind(account.created_at)
                .bind(account.updated_at)
                .fetch_one(&self.pool)
                .await
                .map_err(|err| match &err {
                    sqlx::Error::Database(db) if db.code().as_deref() == Some("23505") => {
                        email_taken()
                    }
                    _ => ApiError::from(err),
                })
        })
    }
    fn get_account_by_email<'a>(
        &'a self,
        email: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<Account>>> {
        Box::pin(async move {
            let sql = format!("SELECT {ACCOUNT_COLS} FROM accounts WHERE email = $1");
            Ok(
                sqlx::query_as::<_, Account>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(email)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn get_account_by_id<'a>(&'a self, id: Uuid) -> BoxFuture<'a, ApiResult<Option<Account>>> {
        Box::pin(async move {
            let sql = format!("SELECT {ACCOUNT_COLS} FROM accounts WHERE id = $1");
            Ok(
                sqlx::query_as::<_, Account>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(id)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn update_account<'a>(&'a self, account: Account) -> BoxFuture<'a, ApiResult<Account>> {
        Box::pin(async move {
            let sql = format!(
                "UPDATE accounts SET email=$2, password_hash=$3, display_name=$4, locale=$5, \
                 email_verified=$6, status=$7, updated_at=$9 WHERE id=$1 RETURNING {ACCOUNT_COLS}"
            );
            Ok(
                sqlx::query_as::<_, Account>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(account.id)
                    .bind(&account.email)
                    .bind(&account.password_hash)
                    .bind(&account.display_name)
                    .bind(&account.locale)
                    .bind(account.email_verified)
                    .bind(&account.status)
                    .bind(account.created_at)
                    .bind(account.updated_at)
                    .fetch_one(&self.pool)
                    .await?,
            )
        })
    }
    fn delete_account<'a>(&'a self, id: Uuid) -> BoxFuture<'a, ApiResult<bool>> {
        Box::pin(async move {
            let result = sqlx::query("DELETE FROM accounts WHERE id = $1")
                .bind(id)
                .execute(&self.pool)
                .await?;
            Ok(result.rows_affected() > 0)
        })
    }
    fn get_oauth_identity<'a>(
        &'a self,
        provider: &'a str,
        subject: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<OAuthIdentity>>> {
        Box::pin(async move {
            Ok(sqlx::query_as::<_, OAuthIdentity>(
                "SELECT id, account_id, provider, provider_subject, email, created_at \
                 FROM oauth_identities WHERE provider=$1 AND provider_subject=$2",
            )
            .bind(provider)
            .bind(subject)
            .fetch_optional(&self.pool)
            .await?)
        })
    }
    fn create_oauth_identity<'a>(
        &'a self,
        identity: OAuthIdentity,
    ) -> BoxFuture<'a, ApiResult<OAuthIdentity>> {
        Box::pin(async move {
            Ok(sqlx::query_as::<_, OAuthIdentity>(
                "INSERT INTO oauth_identities (id, account_id, provider, provider_subject, email, created_at) \
                 VALUES ($1,$2,$3,$4,$5,$6) \
                 RETURNING id, account_id, provider, provider_subject, email, created_at",
            )
            .bind(identity.id)
            .bind(identity.account_id)
            .bind(&identity.provider)
            .bind(&identity.provider_subject)
            .bind(&identity.email)
            .bind(identity.created_at)
            .fetch_one(&self.pool)
            .await?)
        })
    }
    fn create_session<'a>(&'a self, session: Session) -> BoxFuture<'a, ApiResult<Session>> {
        Box::pin(async move {
            let sql = format!(
                "INSERT INTO sessions ({SESSION_COLS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING {SESSION_COLS}"
            );
            Ok(
                sqlx::query_as::<_, Session>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(session.id)
                    .bind(session.account_id)
                    .bind(session.family_id)
                    .bind(&session.access_token_hash)
                    .bind(&session.refresh_token_hash)
                    .bind(&session.csrf_token_hash)
                    .bind(session.access_expires_at)
                    .bind(session.refresh_expires_at)
                    .bind(session.revoked_at)
                    .bind(session.refresh_used_at)
                    .bind(session.created_at)
                    .bind(session.last_seen_at)
                    .fetch_one(&self.pool)
                    .await?,
            )
        })
    }
    fn get_session_by_access_hash<'a>(
        &'a self,
        hash: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<Session>>> {
        Box::pin(async move {
            let sql = format!("SELECT {SESSION_COLS} FROM sessions WHERE access_token_hash=$1");
            Ok(
                sqlx::query_as::<_, Session>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(hash)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn get_session_by_refresh_hash<'a>(
        &'a self,
        hash: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<Session>>> {
        Box::pin(async move {
            let sql = format!("SELECT {SESSION_COLS} FROM sessions WHERE refresh_token_hash=$1");
            Ok(
                sqlx::query_as::<_, Session>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(hash)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn update_session<'a>(&'a self, session: Session) -> BoxFuture<'a, ApiResult<()>> {
        Box::pin(async move {
            sqlx::query(
                "UPDATE sessions SET revoked_at=$2, refresh_used_at=$3, last_seen_at=$4 WHERE id=$1",
            )
            .bind(session.id)
            .bind(session.revoked_at)
            .bind(session.refresh_used_at)
            .bind(session.last_seen_at)
            .execute(&self.pool)
            .await?;
            Ok(())
        })
    }
    fn revoke_session_family<'a>(
        &'a self,
        family_id: Uuid,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<()>> {
        Box::pin(async move {
            sqlx::query(
                "UPDATE sessions SET revoked_at=$2 WHERE family_id=$1 AND revoked_at IS NULL",
            )
            .bind(family_id)
            .bind(now)
            .execute(&self.pool)
            .await?;
            Ok(())
        })
    }
    fn revoke_all_sessions<'a>(
        &'a self,
        account_id: Uuid,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<()>> {
        Box::pin(async move {
            sqlx::query(
                "UPDATE sessions SET revoked_at=$2 WHERE account_id=$1 AND revoked_at IS NULL",
            )
            .bind(account_id)
            .bind(now)
            .execute(&self.pool)
            .await?;
            Ok(())
        })
    }
    fn create_auth_token<'a>(&'a self, token: AuthToken) -> BoxFuture<'a, ApiResult<()>> {
        Box::pin(async move {
            sqlx::query(
                "INSERT INTO auth_tokens (id, account_id, kind, token_hash, expires_at, used_at, created_at) \
                 VALUES ($1,$2,$3,$4,$5,$6,$7)",
            )
            .bind(token.id)
            .bind(token.account_id)
            .bind(&token.kind)
            .bind(&token.token_hash)
            .bind(token.expires_at)
            .bind(token.used_at)
            .bind(token.created_at)
            .execute(&self.pool)
            .await?;
            Ok(())
        })
    }
    fn consume_auth_token<'a>(
        &'a self,
        kind: &'a str,
        token_hash: &'a str,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<Option<AuthToken>>> {
        Box::pin(async move {
            Ok(sqlx::query_as::<_, AuthToken>(
                "UPDATE auth_tokens SET used_at=$3 WHERE kind=$1 AND token_hash=$2 \
                 AND used_at IS NULL AND expires_at > $3 \
                 RETURNING id, account_id, kind, token_hash, expires_at, used_at, created_at",
            )
            .bind(kind)
            .bind(token_hash)
            .bind(now)
            .fetch_optional(&self.pool)
            .await?)
        })
    }
    fn get_settings<'a>(
        &'a self,
        account_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<AccountSettings>>> {
        Box::pin(async move {
            Ok(sqlx::query_as::<_, AccountSettings>(
                "SELECT account_id, settings, version, updated_at FROM account_settings WHERE account_id=$1",
            )
            .bind(account_id)
            .fetch_optional(&self.pool)
            .await?)
        })
    }
    fn upsert_settings<'a>(
        &'a self,
        account_id: Uuid,
        settings: Value,
        expected_version: Option<i64>,
    ) -> BoxFuture<'a, ApiResult<AccountSettings>> {
        Box::pin(async move {
            if let Some(expected) = expected_version {
                let updated = sqlx::query_as::<_, AccountSettings>(
                    "UPDATE account_settings SET settings=$2, version=version+1, updated_at=now() \
                     WHERE account_id=$1 AND version=$3 \
                     RETURNING account_id, settings, version, updated_at",
                )
                .bind(account_id)
                .bind(&settings)
                .bind(expected)
                .fetch_optional(&self.pool)
                .await?;
                return updated.ok_or_else(version_conflict);
            }
            Ok(sqlx::query_as::<_, AccountSettings>(
                "INSERT INTO account_settings (account_id, settings, version, updated_at) \
                 VALUES ($1,$2,1,now()) \
                 ON CONFLICT (account_id) DO UPDATE SET settings=EXCLUDED.settings, \
                 version=account_settings.version+1, updated_at=now() \
                 RETURNING account_id, settings, version, updated_at",
            )
            .bind(account_id)
            .bind(&settings)
            .fetch_one(&self.pool)
            .await?)
        })
    }
    fn create_share<'a>(&'a self, share: Share) -> BoxFuture<'a, ApiResult<Share>> {
        Box::pin(async move {
            let sql = format!(
                "INSERT INTO shares ({SHARE_COLS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING {SHARE_COLS}"
            );
            Ok(
                sqlx::query_as::<_, Share>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(&share.id)
                    .bind(share.owner_id)
                    .bind(&share.encrypted_blob)
                    .bind(share.blob_format_version)
                    .bind(&share.title)
                    .bind(&share.password_hash)
                    .bind(share.max_views)
                    .bind(share.view_count)
                    .bind(share.blob_cleared)
                    .bind(share.expires_at)
                    .bind(share.created_at)
                    .bind(share.updated_at)
                    .bind(share.workspace_id)
                    .bind(&share.visibility)
                    .fetch_one(&self.pool)
                    .await?,
            )
        })
    }
    fn get_share<'a>(&'a self, id: &'a str) -> BoxFuture<'a, ApiResult<Option<Share>>> {
        Box::pin(async move {
            let sql = format!("SELECT {SHARE_COLS} FROM shares WHERE id=$1");
            Ok(
                sqlx::query_as::<_, Share>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(id)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn list_shares<'a>(&'a self, owner_id: Uuid) -> BoxFuture<'a, ApiResult<Vec<Share>>> {
        Box::pin(async move {
            let sql = format!(
                "SELECT {SHARE_COLS} FROM shares WHERE owner_id=$1 ORDER BY created_at DESC"
            );
            Ok(
                sqlx::query_as::<_, Share>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(owner_id)
                    .fetch_all(&self.pool)
                    .await?,
            )
        })
    }
    fn update_share<'a>(&'a self, share: Share) -> BoxFuture<'a, ApiResult<Share>> {
        Box::pin(async move {
            // Metadata only: blob, view counter and cleared flag are preserved.
            let sql = format!(
                "UPDATE shares SET title=$2, password_hash=$3, max_views=$4, expires_at=$5, \
                 updated_at=$6, workspace_id=$7, visibility=$8 WHERE id=$1 RETURNING {SHARE_COLS}"
            );
            Ok(
                sqlx::query_as::<_, Share>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(&share.id)
                    .bind(&share.title)
                    .bind(&share.password_hash)
                    .bind(share.max_views)
                    .bind(share.expires_at)
                    .bind(share.updated_at)
                    .bind(share.workspace_id)
                    .bind(&share.visibility)
                    .fetch_one(&self.pool)
                    .await?,
            )
        })
    }
    fn delete_share<'a>(&'a self, id: &'a str, owner_id: Uuid) -> BoxFuture<'a, ApiResult<bool>> {
        Box::pin(async move {
            let result = sqlx::query("DELETE FROM shares WHERE id=$1 AND owner_id=$2")
                .bind(id)
                .bind(owner_id)
                .execute(&self.pool)
                .await?;
            Ok(result.rows_affected() > 0)
        })
    }
    fn count_active_shares<'a>(
        &'a self,
        owner_id: Uuid,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<i64>> {
        Box::pin(async move {
            let count: i64 = sqlx::query_scalar(
                "SELECT COUNT(*) FROM shares WHERE owner_id=$1 AND expires_at > $2 AND NOT blob_cleared",
            )
            .bind(owner_id)
            .bind(now)
            .fetch_one(&self.pool)
            .await?;
            Ok(count)
        })
    }
    fn increment_share_view<'a>(
        &'a self,
        id: &'a str,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<Option<Share>>> {
        Box::pin(async move {
            let sql = format!(
                "UPDATE shares SET view_count=view_count+1 WHERE id=$1 AND expires_at > $2 \
                 AND NOT blob_cleared AND (max_views IS NULL OR view_count < max_views) \
                 RETURNING {SHARE_COLS}"
            );
            Ok(
                sqlx::query_as::<_, Share>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(id)
                    .bind(now)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn clear_share_blob<'a>(&'a self, id: &'a str) -> BoxFuture<'a, ApiResult<()>> {
        Box::pin(async move {
            sqlx::query(
                "UPDATE shares SET encrypted_blob='\\x'::bytea, blob_cleared=TRUE WHERE id=$1",
            )
            .bind(id)
            .execute(&self.pool)
            .await?;
            Ok(())
        })
    }
    fn create_comment<'a>(
        &'a self,
        comment: ShareComment,
    ) -> BoxFuture<'a, ApiResult<ShareComment>> {
        Box::pin(async move {
            Ok(sqlx::query_as::<_, ShareComment>(
                "INSERT INTO share_comments (id, share_id, encrypted_body, line_side, line_number, author_name, created_at) \
                 VALUES ($1,$2,$3,$4,$5,$6,$7) \
                 RETURNING id, share_id, encrypted_body, line_side, line_number, author_name, created_at",
            )
            .bind(comment.id)
            .bind(&comment.share_id)
            .bind(&comment.encrypted_body)
            .bind(&comment.line_side)
            .bind(comment.line_number)
            .bind(&comment.author_name)
            .bind(comment.created_at)
            .fetch_one(&self.pool)
            .await?)
        })
    }
    fn list_comments<'a>(
        &'a self,
        share_id: &'a str,
    ) -> BoxFuture<'a, ApiResult<Vec<ShareComment>>> {
        Box::pin(async move {
            Ok(sqlx::query_as::<_, ShareComment>(
                "SELECT id, share_id, encrypted_body, line_side, line_number, author_name, created_at \
                 FROM share_comments WHERE share_id=$1 ORDER BY created_at ASC",
            )
            .bind(share_id)
            .fetch_all(&self.pool)
            .await?)
        })
    }
    fn delete_comment<'a>(
        &'a self,
        share_id: &'a str,
        comment_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<bool>> {
        Box::pin(async move {
            let result = sqlx::query("DELETE FROM share_comments WHERE share_id=$1 AND id=$2")
                .bind(share_id)
                .bind(comment_id)
                .execute(&self.pool)
                .await?;
            Ok(result.rows_affected() > 0)
        })
    }
    fn create_folder<'a>(
        &'a self,
        folder: HistoryFolder,
    ) -> BoxFuture<'a, ApiResult<HistoryFolder>> {
        Box::pin(async move {
            Ok(sqlx::query_as::<_, HistoryFolder>(
                "INSERT INTO history_folders (id, owner_id, name, created_at, updated_at) \
                 VALUES ($1,$2,$3,$4,$5) RETURNING id, owner_id, name, created_at, updated_at",
            )
            .bind(folder.id)
            .bind(folder.owner_id)
            .bind(&folder.name)
            .bind(folder.created_at)
            .bind(folder.updated_at)
            .fetch_one(&self.pool)
            .await?)
        })
    }
    fn list_folders<'a>(&'a self, owner_id: Uuid) -> BoxFuture<'a, ApiResult<Vec<HistoryFolder>>> {
        Box::pin(async move {
            Ok(sqlx::query_as::<_, HistoryFolder>(
                "SELECT id, owner_id, name, created_at, updated_at FROM history_folders \
                 WHERE owner_id=$1 ORDER BY created_at ASC",
            )
            .bind(owner_id)
            .fetch_all(&self.pool)
            .await?)
        })
    }
    fn get_folder<'a>(
        &'a self,
        id: Uuid,
        owner_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<HistoryFolder>>> {
        Box::pin(async move {
            Ok(sqlx::query_as::<_, HistoryFolder>(
                "SELECT id, owner_id, name, created_at, updated_at FROM history_folders \
                 WHERE id=$1 AND owner_id=$2",
            )
            .bind(id)
            .bind(owner_id)
            .fetch_optional(&self.pool)
            .await?)
        })
    }
    fn delete_folder<'a>(&'a self, id: Uuid, owner_id: Uuid) -> BoxFuture<'a, ApiResult<bool>> {
        Box::pin(async move {
            let result = sqlx::query("DELETE FROM history_folders WHERE id=$1 AND owner_id=$2")
                .bind(id)
                .bind(owner_id)
                .execute(&self.pool)
                .await?;
            Ok(result.rows_affected() > 0)
        })
    }
    fn create_history<'a>(&'a self, item: HistoryItem) -> BoxFuture<'a, ApiResult<HistoryItem>> {
        Box::pin(async move {
            let sql = format!(
                "INSERT INTO history_items ({HISTORY_COLS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING {HISTORY_COLS}"
            );
            Ok(
                sqlx::query_as::<_, HistoryItem>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(item.id)
                    .bind(item.owner_id)
                    .bind(&item.encrypted_blob)
                    .bind(item.blob_format_version)
                    .bind(&item.title)
                    .bind(&item.format_kind)
                    .bind(item.folder_id)
                    .bind(item.version)
                    .bind(item.created_at)
                    .bind(item.updated_at)
                    .fetch_one(&self.pool)
                    .await?,
            )
        })
    }
    fn list_history<'a>(&'a self, owner_id: Uuid) -> BoxFuture<'a, ApiResult<Vec<HistoryItem>>> {
        Box::pin(async move {
            let sql = format!(
                "SELECT {HISTORY_COLS} FROM history_items WHERE owner_id=$1 ORDER BY created_at DESC"
            );
            Ok(
                sqlx::query_as::<_, HistoryItem>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(owner_id)
                    .fetch_all(&self.pool)
                    .await?,
            )
        })
    }
    fn get_history<'a>(
        &'a self,
        id: Uuid,
        owner_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<HistoryItem>>> {
        Box::pin(async move {
            let sql =
                format!("SELECT {HISTORY_COLS} FROM history_items WHERE id=$1 AND owner_id=$2");
            Ok(
                sqlx::query_as::<_, HistoryItem>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(id)
                    .bind(owner_id)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn update_history<'a>(
        &'a self,
        item: HistoryItem,
        expected_version: Option<i64>,
    ) -> BoxFuture<'a, ApiResult<Option<HistoryItem>>> {
        Box::pin(async move {
            let sql = format!(
                "UPDATE history_items SET encrypted_blob=$3, blob_format_version=$4, title=$5, \
                 format_kind=$6, folder_id=$7, version=version+1, updated_at=$8 \
                 WHERE id=$1 AND owner_id=$2 AND ($9::bigint IS NULL OR version=$9) \
                 RETURNING {HISTORY_COLS}"
            );
            let updated = sqlx::query_as::<_, HistoryItem>(sqlx::AssertSqlSafe(sql.as_str()))
                .bind(item.id)
                .bind(item.owner_id)
                .bind(&item.encrypted_blob)
                .bind(item.blob_format_version)
                .bind(&item.title)
                .bind(&item.format_kind)
                .bind(item.folder_id)
                .bind(item.updated_at)
                .bind(expected_version)
                .fetch_optional(&self.pool)
                .await?;
            if updated.is_some() {
                return Ok(updated);
            }
            // Distinguish "not yours / missing" (404) from a version race (409).
            let exists: Option<Uuid> =
                sqlx::query_scalar("SELECT id FROM history_items WHERE id=$1 AND owner_id=$2")
                    .bind(item.id)
                    .bind(item.owner_id)
                    .fetch_optional(&self.pool)
                    .await?;
            if exists.is_some() {
                Err(version_conflict())
            } else {
                Ok(None)
            }
        })
    }
    fn delete_history<'a>(&'a self, id: Uuid, owner_id: Uuid) -> BoxFuture<'a, ApiResult<bool>> {
        Box::pin(async move {
            let result = sqlx::query("DELETE FROM history_items WHERE id=$1 AND owner_id=$2")
                .bind(id)
                .bind(owner_id)
                .execute(&self.pool)
                .await?;
            Ok(result.rows_affected() > 0)
        })
    }
    fn count_history<'a>(&'a self, owner_id: Uuid) -> BoxFuture<'a, ApiResult<i64>> {
        Box::pin(async move {
            let count: i64 =
                sqlx::query_scalar("SELECT COUNT(*) FROM history_items WHERE owner_id=$1")
                    .bind(owner_id)
                    .fetch_one(&self.pool)
                    .await?;
            Ok(count)
        })
    }
    fn get_subscription<'a>(
        &'a self,
        account_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<Subscription>>> {
        Box::pin(async move {
            let sql = format!("SELECT {SUBSCRIPTION_COLS} FROM subscriptions WHERE account_id=$1");
            Ok(
                sqlx::query_as::<_, Subscription>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(account_id)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn upsert_subscription<'a>(
        &'a self,
        subscription: Subscription,
    ) -> BoxFuture<'a, ApiResult<Subscription>> {
        Box::pin(async move {
            let sql = format!(
                "INSERT INTO subscriptions ({SUBSCRIPTION_COLS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) \
                 ON CONFLICT (account_id) DO UPDATE SET plan=EXCLUDED.plan, status=EXCLUDED.status, \
                 current_period_end=EXCLUDED.current_period_end, provider=EXCLUDED.provider, \
                 provider_ref=EXCLUDED.provider_ref, \
                 cancel_at_period_end=EXCLUDED.cancel_at_period_end, updated_at=EXCLUDED.updated_at \
                 RETURNING {SUBSCRIPTION_COLS}"
            );
            Ok(
                sqlx::query_as::<_, Subscription>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(subscription.id)
                    .bind(subscription.account_id)
                    .bind(&subscription.plan)
                    .bind(&subscription.status)
                    .bind(subscription.current_period_end)
                    .bind(&subscription.provider)
                    .bind(&subscription.provider_ref)
                    .bind(subscription.cancel_at_period_end)
                    .bind(subscription.created_at)
                    .bind(subscription.updated_at)
                    .fetch_one(&self.pool)
                    .await?,
            )
        })
    }
    fn create_checkout<'a>(
        &'a self,
        checkout: CheckoutSession,
    ) -> BoxFuture<'a, ApiResult<CheckoutSession>> {
        Box::pin(async move {
            let sql = format!(
                "INSERT INTO checkout_sessions ({CHECKOUT_COLS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING {CHECKOUT_COLS}"
            );
            Ok(
                sqlx::query_as::<_, CheckoutSession>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(checkout.id)
                    .bind(checkout.account_id)
                    .bind(&checkout.plan)
                    .bind(&checkout.provider)
                    .bind(&checkout.status)
                    .bind(checkout.created_at)
                    .bind(checkout.updated_at)
                    .bind(checkout.amount)
                    .bind(&checkout.currency)
                    .bind(&checkout.provider_ref)
                    .bind(&checkout.checkout_url)
                    .bind(&checkout.payment_ref)
                    .bind(checkout.expires_at)
                    .fetch_one(&self.pool)
                    .await?,
            )
        })
    }
    fn get_checkout<'a>(
        &'a self,
        id: Uuid,
        owner_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<CheckoutSession>>> {
        Box::pin(async move {
            let sql = format!(
                "SELECT {CHECKOUT_COLS} FROM checkout_sessions WHERE id=$1 AND account_id=$2"
            );
            Ok(
                sqlx::query_as::<_, CheckoutSession>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(id)
                    .bind(owner_id)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn update_checkout<'a>(
        &'a self,
        checkout: CheckoutSession,
    ) -> BoxFuture<'a, ApiResult<CheckoutSession>> {
        Box::pin(async move {
            let sql = format!(
                "UPDATE checkout_sessions SET status=$3, updated_at=$4, amount=$5, currency=$6, \
                 provider_ref=$7, checkout_url=$8, payment_ref=$9, expires_at=$10 \
                 WHERE id=$1 AND account_id=$2 RETURNING {CHECKOUT_COLS}"
            );
            Ok(
                sqlx::query_as::<_, CheckoutSession>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(checkout.id)
                    .bind(checkout.account_id)
                    .bind(&checkout.status)
                    .bind(checkout.updated_at)
                    .bind(checkout.amount)
                    .bind(&checkout.currency)
                    .bind(&checkout.provider_ref)
                    .bind(&checkout.checkout_url)
                    .bind(&checkout.payment_ref)
                    .bind(checkout.expires_at)
                    .fetch_one(&self.pool)
                    .await?,
            )
        })
    }
    fn create_receipt<'a>(
        &'a self,
        receipt: BillingReceipt,
    ) -> BoxFuture<'a, ApiResult<BillingReceipt>> {
        Box::pin(async move {
            let sql = format!(
                "INSERT INTO billing_receipts ({RECEIPT_COLS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING {RECEIPT_COLS}"
            );
            Ok(
                sqlx::query_as::<_, BillingReceipt>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(receipt.id)
                    .bind(receipt.account_id)
                    .bind(receipt.checkout_id)
                    .bind(&receipt.plan)
                    .bind(&receipt.provider)
                    .bind(receipt.amount)
                    .bind(&receipt.currency)
                    .bind(&receipt.status)
                    .bind(receipt.created_at)
                    .bind(&receipt.provider_ref)
                    .fetch_one(&self.pool)
                    .await?,
            )
        })
    }
    fn list_receipts<'a>(
        &'a self,
        owner_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Vec<BillingReceipt>>> {
        Box::pin(async move {
            let sql = format!(
                "SELECT {RECEIPT_COLS} FROM billing_receipts WHERE account_id=$1 ORDER BY created_at DESC"
            );
            Ok(
                sqlx::query_as::<_, BillingReceipt>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(owner_id)
                    .fetch_all(&self.pool)
                    .await?,
            )
        })
    }
    fn get_receipt_by_checkout<'a>(
        &'a self,
        checkout_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<BillingReceipt>>> {
        Box::pin(async move {
            let sql = format!("SELECT {RECEIPT_COLS} FROM billing_receipts WHERE checkout_id=$1");
            Ok(
                sqlx::query_as::<_, BillingReceipt>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(checkout_id)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn get_checkout_by_id<'a>(
        &'a self,
        id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<CheckoutSession>>> {
        Box::pin(async move {
            let sql = format!("SELECT {CHECKOUT_COLS} FROM checkout_sessions WHERE id=$1");
            Ok(
                sqlx::query_as::<_, CheckoutSession>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(id)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn get_checkout_by_provider_ref<'a>(
        &'a self,
        provider: &'a str,
        provider_ref: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<CheckoutSession>>> {
        Box::pin(async move {
            let sql = format!(
                "SELECT {CHECKOUT_COLS} FROM checkout_sessions WHERE provider=$1 AND provider_ref=$2"
            );
            Ok(
                sqlx::query_as::<_, CheckoutSession>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(provider)
                    .bind(provider_ref)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn get_checkout_by_payment_ref<'a>(
        &'a self,
        payment_ref: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<CheckoutSession>>> {
        Box::pin(async move {
            let sql = format!("SELECT {CHECKOUT_COLS} FROM checkout_sessions WHERE payment_ref=$1");
            Ok(
                sqlx::query_as::<_, CheckoutSession>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(payment_ref)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn get_subscription_by_provider_ref<'a>(
        &'a self,
        provider: &'a str,
        provider_ref: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<Subscription>>> {
        Box::pin(async move {
            let sql = format!(
                "SELECT {SUBSCRIPTION_COLS} FROM subscriptions WHERE provider=$1 AND provider_ref=$2"
            );
            Ok(
                sqlx::query_as::<_, Subscription>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(provider)
                    .bind(provider_ref)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn get_receipt_by_provider_ref<'a>(
        &'a self,
        provider: &'a str,
        provider_ref: &'a str,
    ) -> BoxFuture<'a, ApiResult<Option<BillingReceipt>>> {
        Box::pin(async move {
            let sql = format!(
                "SELECT {RECEIPT_COLS} FROM billing_receipts WHERE provider=$1 AND provider_ref=$2"
            );
            Ok(
                sqlx::query_as::<_, BillingReceipt>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(provider)
                    .bind(provider_ref)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn record_billing_event<'a>(&'a self, event: BillingEvent) -> BoxFuture<'a, ApiResult<bool>> {
        Box::pin(async move {
            let result = sqlx::query(
                "INSERT INTO billing_events (id, provider, provider_event_id, account_id, event_kind, processed_at) \
                 VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (provider, provider_event_id) DO NOTHING",
            )
            .bind(event.id)
            .bind(&event.provider)
            .bind(&event.provider_event_id)
            .bind(event.account_id)
            .bind(&event.event_kind)
            .bind(event.processed_at)
            .execute(&self.pool)
            .await?;
            Ok(result.rows_affected() > 0)
        })
    }
    fn cleanup_expired<'a>(
        &'a self,
        now: DateTime<Utc>,
    ) -> BoxFuture<'a, ApiResult<CleanupCounts>> {
        Box::pin(async move {
            let shares = sqlx::query("DELETE FROM shares WHERE expires_at <= $1")
                .bind(now)
                .execute(&self.pool)
                .await?;
            let sessions = sqlx::query("DELETE FROM sessions WHERE refresh_expires_at <= $1")
                .bind(now)
                .execute(&self.pool)
                .await?;
            let tokens = sqlx::query("DELETE FROM auth_tokens WHERE expires_at <= $1")
                .bind(now)
                .execute(&self.pool)
                .await?;
            Ok(CleanupCounts {
                shares_deleted: shares.rows_affected(),
                sessions_deleted: sessions.rows_affected(),
                auth_tokens_deleted: tokens.rows_affected(),
            })
        })
    }

    fn p4_put<'a>(
        &'a self,
        kind: &'a str,
        id: &'a str,
        data: Value,
    ) -> BoxFuture<'a, ApiResult<Value>> {
        Box::pin(async move {
            let table = p4_table(kind)?;
            let sql = format!("INSERT INTO {table} (id, data) VALUES ($1,$2) ON CONFLICT (id) DO UPDATE SET data=EXCLUDED.data, updated_at=now() RETURNING data");
            Ok(
                sqlx::query_scalar::<_, Value>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(id)
                    .bind(&data)
                    .fetch_one(&self.pool)
                    .await?,
            )
        })
    }
    fn p4_get<'a>(&'a self, kind: &'a str, id: &'a str) -> BoxFuture<'a, ApiResult<Option<Value>>> {
        Box::pin(async move {
            let table = p4_table(kind)?;
            let sql = format!("SELECT data FROM {table} WHERE id=$1");
            Ok(
                sqlx::query_scalar::<_, Value>(sqlx::AssertSqlSafe(sql.as_str()))
                    .bind(id)
                    .fetch_optional(&self.pool)
                    .await?,
            )
        })
    }
    fn p4_list<'a>(&'a self, kind: &'a str) -> BoxFuture<'a, ApiResult<Vec<Value>>> {
        Box::pin(async move {
            let table = p4_table(kind)?;
            let sql = format!("SELECT data FROM {table} ORDER BY created_at");
            Ok(
                sqlx::query_scalar::<_, Value>(sqlx::AssertSqlSafe(sql.as_str()))
                    .fetch_all(&self.pool)
                    .await?,
            )
        })
    }
    fn p4_delete<'a>(&'a self, kind: &'a str, id: &'a str) -> BoxFuture<'a, ApiResult<bool>> {
        Box::pin(async move {
            let table = p4_table(kind)?;
            let sql = format!("DELETE FROM {table} WHERE id=$1");
            Ok(sqlx::query(sqlx::AssertSqlSafe(sql.as_str()))
                .bind(id)
                .execute(&self.pool)
                .await?
                .rows_affected()
                > 0)
        })
    }
    fn list_accounts<'a>(&'a self) -> BoxFuture<'a, ApiResult<Vec<Account>>> {
        Box::pin(async move {
            let sql = format!("SELECT {ACCOUNT_COLS} FROM accounts ORDER BY created_at");
            Ok(
                sqlx::query_as::<_, Account>(sqlx::AssertSqlSafe(sql.as_str()))
                    .fetch_all(&self.pool)
                    .await?,
            )
        })
    }
    fn list_all_shares<'a>(&'a self) -> BoxFuture<'a, ApiResult<Vec<Share>>> {
        Box::pin(async move {
            let sql = format!("SELECT {SHARE_COLS} FROM shares ORDER BY created_at DESC");
            Ok(
                sqlx::query_as::<_, Share>(sqlx::AssertSqlSafe(sql.as_str()))
                    .fetch_all(&self.pool)
                    .await?,
            )
        })
    }
}
