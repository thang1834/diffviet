//! Environment configuration with fail-fast validation.
//!
//! Every value that is still an undecided product assumption (share expiry,
//! quotas, prices) is configurable here so a later decision is a config
//! change, not a code change. Secrets only ever come from the environment.

use std::env;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AppEnv {
    Development,
    Test,
    Production,
}

impl AppEnv {
    pub fn is_development(&self) -> bool {
        matches!(self, AppEnv::Development)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MailProvider {
    Dev,
    Smtp,
}

#[derive(Debug, Clone, Default)]
pub struct OAuthProviderConfig {
    pub client_id: Option<String>,
    pub client_secret: Option<String>,
    pub redirect_uri: Option<String>,
    /// Overridable only as a test seam / provider migration path.
    pub token_url: String,
    pub userinfo_url: String,
    pub authorize_url: String,
}

impl OAuthProviderConfig {
    pub fn is_configured(&self) -> bool {
        self.client_id.is_some() && self.client_secret.is_some() && self.redirect_uri.is_some()
    }
}

#[derive(Debug, Clone)]
pub struct PlanLimits {
    pub share_max_count: i64,
    pub share_max_blob_bytes: usize,
    pub history_max_count: i64,
    pub history_max_blob_bytes: usize,
}

#[derive(Debug, Clone)]
pub struct Config {
    pub host: String,
    pub port: u16,
    pub app_env: AppEnv,
    pub database_url: Option<String>,
    pub cors_allowed_origins: Vec<String>,
    pub cookie_secure: bool,
    pub access_ttl_secs: i64,
    pub refresh_ttl_secs: i64,
    pub share_default_expiry_days: i64,
    pub mail_provider: MailProvider,
    pub smtp_host: Option<String>,
    pub smtp_port: u16,
    pub smtp_from: Option<String>,
    pub smtp_username: Option<String>,
    pub smtp_password: Option<String>,
    pub oauth_google: OAuthProviderConfig,
    pub oauth_github: OAuthProviderConfig,
    pub oauth_success_redirect: Option<String>,
    /// `None` = billing disabled, `Some("mock")` = mock provider frame.
    pub payment_provider: Option<String>,
    pub admin_cleanup_token: Option<String>,
    pub body_limit_bytes: usize,
    pub cleanup_interval_secs: u64,
    pub free_limits: PlanLimits,
    pub pro_limits: PlanLimits,
    pub team_limits: PlanLimits,
    pub auth_rate_limit: usize,
    pub auth_rate_window_secs: u64,
    pub share_create_rate_limit: usize,
    pub share_create_rate_window_secs: u64,
    pub comment_rate_limit: usize,
    pub comment_rate_window_secs: u64,
    pub share_view_rate_limit: usize,
    pub share_view_rate_window_secs: u64,
    // Phase 4 (assumptions undecided, env-tunable).
    pub platform_admin_emails: Vec<String>,
    pub api_rate_limit: usize,
    pub api_rate_window_secs: u64,
    pub api_free_monthly_credits: i64,
    pub api_pro_monthly_credits: i64,
    pub api_team_monthly_credits: i64,
    pub api_max_input_bytes: usize,
    pub url_fetch_max_bytes: usize,
    pub url_fetch_timeout_secs: u64,
    pub webhook_allow_http_localhost: bool,
    pub webhook_signing_pepper: String,
    pub oidc_issuer: Option<String>,
    pub oidc_client_id: Option<String>,
    pub oidc_client_secret: Option<String>,
    pub oidc_redirect_uri: Option<String>,
}

impl Config {
    pub fn api_monthly_credits(&self, plan: &str) -> i64 {
        match plan {
            "pro" => self.api_pro_monthly_credits,
            "team" => self.api_team_monthly_credits,
            _ => self.api_free_monthly_credits,
        }
    }
    pub fn oidc_configured(&self) -> bool {
        self.oidc_issuer.is_some()
            && self.oidc_client_id.is_some()
            && self.oidc_client_secret.is_some()
            && self.oidc_redirect_uri.is_some()
    }
    pub fn limits_for_plan(&self, plan: &str) -> &PlanLimits {
        match plan {
            "pro" => &self.pro_limits,
            "team" => &self.team_limits,
            _ => &self.free_limits,
        }
    }

    /// Defaults used by tests and local development (in-memory store).
    pub fn for_test() -> Self {
        Config {
            host: "127.0.0.1".to_string(),
            port: 8080,
            app_env: AppEnv::Development,
            database_url: None,
            cors_allowed_origins: vec!["http://localhost:3000".to_string()],
            cookie_secure: false,
            access_ttl_secs: 900,
            refresh_ttl_secs: 30 * 24 * 3600,
            share_default_expiry_days: 7,
            mail_provider: MailProvider::Dev,
            smtp_host: None,
            smtp_port: 587,
            smtp_from: None,
            smtp_username: None,
            smtp_password: None,
            oauth_google: OAuthProviderConfig {
                authorize_url: "https://accounts.google.com/o/oauth2/v2/auth".to_string(),
                token_url: "https://oauth2.googleapis.com/token".to_string(),
                userinfo_url: "https://openidconnect.googleapis.com/v1/userinfo".to_string(),
                ..Default::default()
            },
            oauth_github: OAuthProviderConfig {
                authorize_url: "https://github.com/login/oauth/authorize".to_string(),
                token_url: "https://github.com/login/oauth/access_token".to_string(),
                userinfo_url: "https://api.github.com/user".to_string(),
                ..Default::default()
            },
            oauth_success_redirect: None,
            payment_provider: None,
            admin_cleanup_token: None,
            body_limit_bytes: 16 * 1024 * 1024,
            cleanup_interval_secs: 3600,
            // Quota numbers are undecided assumptions (pricing not decided).
            free_limits: PlanLimits {
                share_max_count: 10,
                share_max_blob_bytes: 1024 * 1024,
                history_max_count: 50,
                history_max_blob_bytes: 1024 * 1024,
            },
            pro_limits: PlanLimits {
                share_max_count: 200,
                share_max_blob_bytes: 10 * 1024 * 1024,
                history_max_count: 1000,
                history_max_blob_bytes: 10 * 1024 * 1024,
            },
            team_limits: PlanLimits {
                share_max_count: 1000,
                share_max_blob_bytes: 10 * 1024 * 1024,
                history_max_count: 5000,
                history_max_blob_bytes: 10 * 1024 * 1024,
            },
            auth_rate_limit: 60,
            auth_rate_window_secs: 900,
            share_create_rate_limit: 60,
            share_create_rate_window_secs: 3600,
            comment_rate_limit: 60,
            comment_rate_window_secs: 3600,
            share_view_rate_limit: 300,
            share_view_rate_window_secs: 3600,
            platform_admin_emails: Vec::new(),
            api_rate_limit: 120,
            api_rate_window_secs: 60,
            api_free_monthly_credits: 100,
            api_pro_monthly_credits: 5000,
            api_team_monthly_credits: 50000,
            api_max_input_bytes: 1024 * 1024,
            url_fetch_max_bytes: 2 * 1024 * 1024,
            url_fetch_timeout_secs: 10,
            webhook_allow_http_localhost: true,
            webhook_signing_pepper: "dev-only-webhook-pepper-change-me".to_string(),
            oidc_issuer: None,
            oidc_client_id: None,
            oidc_client_secret: None,
            oidc_redirect_uri: None,
        }
    }

    pub fn from_env() -> Result<Self, String> {
        let mut cfg = Config::for_test();
        cfg.host = get_any(&["HOST", "BACKEND_HOST"]).unwrap_or(cfg.host);
        if let Some(port) = get_any(&["PORT", "BACKEND_PORT"]) {
            cfg.port = parse(&port, "PORT")?;
        }
        cfg.app_env = match env::var("APP_ENV")
            .unwrap_or_else(|_| "development".into())
            .as_str()
        {
            "development" | "dev" => AppEnv::Development,
            "test" => AppEnv::Test,
            "production" | "prod" => AppEnv::Production,
            other => {
                return Err(format!(
                    "APP_ENV must be development|test|production, got {other:?}"
                ))
            }
        };
        cfg.database_url = non_empty("DATABASE_URL");
        if let Some(origins) = non_empty("CORS_ALLOWED_ORIGINS") {
            cfg.cors_allowed_origins = origins
                .split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect();
            if cfg.cors_allowed_origins.is_empty() {
                return Err("CORS_ALLOWED_ORIGINS must list at least one origin".into());
            }
            if cfg.cors_allowed_origins.iter().any(|o| o == "*") {
                return Err(
                    "CORS_ALLOWED_ORIGINS must not contain * (credentials are enabled)".into(),
                );
            }
        }
        cfg.cookie_secure = match non_empty("COOKIE_SECURE") {
            Some(v) => parse_bool(&v, "COOKIE_SECURE")?,
            None => cfg.app_env == AppEnv::Production,
        };
        if let Some(v) = get_any(&["ACCESS_TTL_SECS", "ACCESS_TTL"]) {
            cfg.access_ttl_secs = parse(&v, "ACCESS_TTL")?;
        }
        if let Some(v) = get_any(&["REFRESH_TTL_SECS", "REFRESH_TTL"]) {
            cfg.refresh_ttl_secs = parse(&v, "REFRESH_TTL")?;
        }
        if cfg.access_ttl_secs <= 0 || cfg.refresh_ttl_secs <= cfg.access_ttl_secs {
            return Err(
                "ACCESS_TTL must be positive and REFRESH_TTL greater than ACCESS_TTL".into(),
            );
        }
        if let Some(v) = non_empty("SHARE_DEFAULT_EXPIRY_DAYS") {
            cfg.share_default_expiry_days = parse(&v, "SHARE_DEFAULT_EXPIRY_DAYS")?;
        }
        if !(1..=90).contains(&cfg.share_default_expiry_days) {
            return Err(
                "SHARE_DEFAULT_EXPIRY_DAYS must be within 1..=90 (undecided assumption)".into(),
            );
        }
        cfg.mail_provider = match env::var("MAIL_PROVIDER")
            .unwrap_or_else(|_| "dev".into())
            .as_str()
        {
            "dev" => MailProvider::Dev,
            "smtp" => MailProvider::Smtp,
            other => return Err(format!("MAIL_PROVIDER must be dev|smtp, got {other:?}")),
        };
        cfg.smtp_host = non_empty("SMTP_HOST");
        cfg.smtp_from = non_empty("SMTP_FROM");
        cfg.smtp_username = non_empty("SMTP_USERNAME");
        cfg.smtp_password = non_empty("SMTP_PASSWORD");
        if let Some(v) = non_empty("SMTP_PORT") {
            cfg.smtp_port = parse(&v, "SMTP_PORT")?;
        }
        if cfg.mail_provider == MailProvider::Smtp
            && (cfg.smtp_host.is_none() || cfg.smtp_from.is_none())
        {
            return Err("MAIL_PROVIDER=smtp requires SMTP_HOST and SMTP_FROM".into());
        }
        if cfg.app_env == AppEnv::Production && cfg.mail_provider == MailProvider::Dev {
            return Err("MAIL_PROVIDER=dev is not allowed with APP_ENV=production".into());
        }
        cfg.oauth_google.client_id = non_empty("OAUTH_GOOGLE_CLIENT_ID");
        cfg.oauth_google.client_secret = non_empty("OAUTH_GOOGLE_CLIENT_SECRET");
        cfg.oauth_google.redirect_uri = non_empty("OAUTH_GOOGLE_REDIRECT_URI");
        if let Some(v) = non_empty("OAUTH_GOOGLE_TOKEN_URL") {
            cfg.oauth_google.token_url = v;
        }
        if let Some(v) = non_empty("OAUTH_GOOGLE_USERINFO_URL") {
            cfg.oauth_google.userinfo_url = v;
        }
        cfg.oauth_github.client_id = non_empty("OAUTH_GITHUB_CLIENT_ID");
        cfg.oauth_github.client_secret = non_empty("OAUTH_GITHUB_CLIENT_SECRET");
        cfg.oauth_github.redirect_uri = non_empty("OAUTH_GITHUB_REDIRECT_URI");
        if let Some(v) = non_empty("OAUTH_GITHUB_TOKEN_URL") {
            cfg.oauth_github.token_url = v;
        }
        if let Some(v) = non_empty("OAUTH_GITHUB_USERINFO_URL") {
            cfg.oauth_github.userinfo_url = v;
        }
        cfg.oauth_success_redirect = non_empty("OAUTH_SUCCESS_REDIRECT");
        cfg.payment_provider = match non_empty("PAYMENT_PROVIDER").as_deref() {
            None => None,
            Some("mock") => Some("mock".to_string()),
            Some(other) => {
                return Err(format!(
                    "PAYMENT_PROVIDER must be empty (disabled) or mock, got {other:?}; no real provider is decided yet"
                ))
            }
        };
        cfg.admin_cleanup_token = non_empty("ADMIN_CLEANUP_TOKEN");
        if let Some(v) = non_empty("BODY_LIMIT_BYTES") {
            cfg.body_limit_bytes = parse(&v, "BODY_LIMIT_BYTES")?;
        }
        if let Some(v) = non_empty("CLEANUP_INTERVAL_SECS") {
            cfg.cleanup_interval_secs = parse(&v, "CLEANUP_INTERVAL_SECS")?;
        }
        // Quota overrides (undecided assumptions, env-tunable).
        quota(
            &mut cfg.free_limits.share_max_count,
            "QUOTA_FREE_SHARE_MAX_COUNT",
        )?;
        quota(
            &mut cfg.pro_limits.share_max_count,
            "QUOTA_PRO_SHARE_MAX_COUNT",
        )?;
        quota(
            &mut cfg.team_limits.share_max_count,
            "QUOTA_TEAM_SHARE_MAX_COUNT",
        )?;
        quota_usize(
            &mut cfg.free_limits.share_max_blob_bytes,
            "QUOTA_FREE_SHARE_MAX_BLOB_BYTES",
        )?;
        quota_usize(
            &mut cfg.pro_limits.share_max_blob_bytes,
            "QUOTA_PRO_SHARE_MAX_BLOB_BYTES",
        )?;
        quota_usize(
            &mut cfg.team_limits.share_max_blob_bytes,
            "QUOTA_TEAM_SHARE_MAX_BLOB_BYTES",
        )?;
        quota(
            &mut cfg.free_limits.history_max_count,
            "QUOTA_FREE_HISTORY_MAX_COUNT",
        )?;
        quota(
            &mut cfg.pro_limits.history_max_count,
            "QUOTA_PRO_HISTORY_MAX_COUNT",
        )?;
        quota(
            &mut cfg.team_limits.history_max_count,
            "QUOTA_TEAM_HISTORY_MAX_COUNT",
        )?;
        quota_usize(
            &mut cfg.free_limits.history_max_blob_bytes,
            "QUOTA_FREE_HISTORY_MAX_BLOB_BYTES",
        )?;
        quota_usize(
            &mut cfg.pro_limits.history_max_blob_bytes,
            "QUOTA_PRO_HISTORY_MAX_BLOB_BYTES",
        )?;
        quota_usize(
            &mut cfg.team_limits.history_max_blob_bytes,
            "QUOTA_TEAM_HISTORY_MAX_BLOB_BYTES",
        )?;
        if let Some(v) = non_empty("AUTH_RATE_LIMIT") {
            cfg.auth_rate_limit = parse(&v, "AUTH_RATE_LIMIT")?;
        }
        if let Some(v) = non_empty("AUTH_RATE_WINDOW_SECS") {
            cfg.auth_rate_window_secs = parse(&v, "AUTH_RATE_WINDOW_SECS")?;
        }
        if let Some(v) = non_empty("SHARE_CREATE_RATE_LIMIT") {
            cfg.share_create_rate_limit = parse(&v, "SHARE_CREATE_RATE_LIMIT")?;
        }
        if let Some(v) = non_empty("COMMENT_RATE_LIMIT") {
            cfg.comment_rate_limit = parse(&v, "COMMENT_RATE_LIMIT")?;
        }
        if let Some(v) = non_empty("SHARE_VIEW_RATE_LIMIT") {
            cfg.share_view_rate_limit = parse(&v, "SHARE_VIEW_RATE_LIMIT")?;
        }
        if let Some(v) = non_empty("PLATFORM_ADMIN_EMAILS") {
            cfg.platform_admin_emails = v
                .split(',')
                .map(|s| s.trim().to_ascii_lowercase())
                .filter(|s| !s.is_empty())
                .collect();
        }
        if let Some(v) = non_empty("API_RATE_LIMIT") {
            cfg.api_rate_limit = parse(&v, "API_RATE_LIMIT")?;
        }
        if let Some(v) = non_empty("API_FREE_MONTHLY_CREDITS") {
            cfg.api_free_monthly_credits = parse(&v, "API_FREE_MONTHLY_CREDITS")?;
        }
        if let Some(v) = non_empty("API_PRO_MONTHLY_CREDITS") {
            cfg.api_pro_monthly_credits = parse(&v, "API_PRO_MONTHLY_CREDITS")?;
        }
        if let Some(v) = non_empty("API_TEAM_MONTHLY_CREDITS") {
            cfg.api_team_monthly_credits = parse(&v, "API_TEAM_MONTHLY_CREDITS")?;
        }
        if let Some(v) = non_empty("API_MAX_INPUT_BYTES") {
            cfg.api_max_input_bytes = parse(&v, "API_MAX_INPUT_BYTES")?;
        }
        if let Some(v) = non_empty("URL_FETCH_MAX_BYTES") {
            cfg.url_fetch_max_bytes = parse(&v, "URL_FETCH_MAX_BYTES")?;
        }
        if let Some(v) = non_empty("URL_FETCH_TIMEOUT_SECS") {
            cfg.url_fetch_timeout_secs = parse(&v, "URL_FETCH_TIMEOUT_SECS")?;
        }
        if let Some(v) = non_empty("WEBHOOK_ALLOW_HTTP_LOCALHOST") {
            cfg.webhook_allow_http_localhost = parse_bool(&v, "WEBHOOK_ALLOW_HTTP_LOCALHOST")?;
        }
        if let Some(v) = non_empty("WEBHOOK_SIGNING_PEPPER") {
            cfg.webhook_signing_pepper = v;
        }
        cfg.oidc_issuer = non_empty("OIDC_ISSUER");
        cfg.oidc_client_id = non_empty("OIDC_CLIENT_ID");
        cfg.oidc_client_secret = non_empty("OIDC_CLIENT_SECRET");
        cfg.oidc_redirect_uri = non_empty("OIDC_REDIRECT_URI");
        if cfg.oidc_issuer.is_some() != cfg.oidc_client_id.is_some() {
            return Err("OIDC_ISSUER and OIDC_CLIENT_ID must be set together".into());
        }
        Ok(cfg)
    }
}

fn non_empty(name: &str) -> Option<String> {
    env::var(name)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

fn get_any(names: &[&str]) -> Option<String> {
    names.iter().find_map(|n| non_empty(n))
}

fn parse<T: std::str::FromStr>(value: &str, name: &str) -> Result<T, String> {
    value
        .parse::<T>()
        .map_err(|_| format!("{name} has invalid value {value:?}"))
}

fn parse_bool(value: &str, name: &str) -> Result<bool, String> {
    match value.to_ascii_lowercase().as_str() {
        "true" | "1" | "yes" => Ok(true),
        "false" | "0" | "no" => Ok(false),
        _ => Err(format!("{name} must be true|false")),
    }
}

fn quota(slot: &mut i64, name: &str) -> Result<(), String> {
    if let Some(v) = non_empty(name) {
        *slot = parse(&v, name)?;
        if *slot < 0 {
            return Err(format!("{name} must be >= 0"));
        }
    }
    Ok(())
}

fn quota_usize(slot: &mut usize, name: &str) -> Result<(), String> {
    if let Some(v) = non_empty(name) {
        *slot = parse(&v, name)?;
    }
    Ok(())
}
