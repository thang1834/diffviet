//! Transactional mail seam. `dev` keeps messages in an in-memory outbox that
//! is only exposed when APP_ENV=development; `smtp` speaks plain SMTP to a
//! configured relay (e.g. a local mailpit or an internal relay). Real
//! provider delivery (TLS/auth to a public provider) is not verified yet.

use std::future::Future;
use std::pin::Pin;
use std::sync::Mutex;

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use chrono::{DateTime, Utc};
use serde::Serialize;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpStream;

use crate::config::Config;
use crate::error::{ApiError, ApiResult};

pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OutboxMessage {
    pub kind: String,
    pub email: String,
    pub token: String,
    pub created_at: DateTime<Utc>,
}

pub trait Mailer: Send + Sync {
    fn send_token<'a>(
        &'a self,
        kind: &'a str,
        email: &'a str,
        token: &'a str,
    ) -> BoxFuture<'a, ApiResult<()>>;
}

/// Development outbox. Tokens are visible here and (in development only) in
/// API responses so local flows can be exercised without a mail server.
#[derive(Default)]
pub struct DevOutbox {
    messages: Mutex<Vec<OutboxMessage>>,
}

impl DevOutbox {
    pub fn new() -> Self {
        DevOutbox {
            messages: Mutex::new(Vec::new()),
        }
    }

    pub fn messages(&self) -> Vec<OutboxMessage> {
        self.messages
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }

    pub fn push(&self, kind: &str, email: &str, token: &str) {
        self.messages
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .push(OutboxMessage {
                kind: kind.to_string(),
                email: email.to_string(),
                token: token.to_string(),
                created_at: Utc::now(),
            });
    }
}

impl Mailer for DevOutbox {
    fn send_token<'a>(
        &'a self,
        kind: &'a str,
        email: &'a str,
        token: &'a str,
    ) -> BoxFuture<'a, ApiResult<()>> {
        Box::pin(async move {
            self.push(kind, email, token);
            tracing::info!(kind, "dev mail queued in outbox");
            Ok(())
        })
    }
}

/// Minimal SMTP client for a configured relay. No STARTTLS yet: point it at
/// a local/trusted relay, not directly at a public provider.
pub struct SmtpMailer {
    host: String,
    port: u16,
    from: String,
    username: Option<String>,
    password: Option<String>,
}

impl SmtpMailer {
    pub fn from_config(config: &Config) -> ApiResult<Self> {
        Ok(SmtpMailer {
            host: config.smtp_host.clone().ok_or_else(ApiError::internal)?,
            port: config.smtp_port,
            from: config.smtp_from.clone().ok_or_else(ApiError::internal)?,
            username: config.smtp_username.clone(),
            password: config.smtp_password.clone(),
        })
    }
}

impl Mailer for SmtpMailer {
    fn send_token<'a>(
        &'a self,
        kind: &'a str,
        email: &'a str,
        token: &'a str,
    ) -> BoxFuture<'a, ApiResult<()>> {
        Box::pin(async move {
            let subject = match kind {
                "email_verification" => "Verify your DiffViet email",
                "password_reset" => "Reset your DiffViet password",
                _ => "DiffViet account message",
            };
            let body = format!(
                "Subject: {subject}\r\nFrom: {}\r\nTo: {email}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nYour DiffViet {kind} token is: {token}\r\nIt expires soon and can be used once.\r\n",
                self.from
            );
            self.deliver(email, &body).await.map_err(|err| {
                tracing::error!(error = %err, "smtp delivery failed");
                ApiError::new(
                    axum::http::StatusCode::BAD_GATEWAY,
                    "mail_delivery_failed",
                    "Email could not be delivered. Please retry later.",
                )
            })
        })
    }
}

impl SmtpMailer {
    async fn deliver(&self, email: &str, body: &str) -> std::io::Result<()> {
        let stream = TcpStream::connect((self.host.as_str(), self.port)).await?;
        let (read_half, mut write_half) = stream.into_split();
        let mut reader = BufReader::new(read_half);
        expect(&mut reader, "220").await?;
        command(&mut reader, &mut write_half, "EHLO diffviet", "250").await?;
        if let (Some(username), Some(password)) = (&self.username, &self.password) {
            command(&mut reader, &mut write_half, "AUTH LOGIN", "334").await?;
            command(
                &mut reader,
                &mut write_half,
                &STANDARD.encode(username),
                "334",
            )
            .await?;
            command(
                &mut reader,
                &mut write_half,
                &STANDARD.encode(password),
                "235",
            )
            .await?;
        }
        command(
            &mut reader,
            &mut write_half,
            &format!("MAIL FROM:<{}>", self.from),
            "250",
        )
        .await?;
        command(
            &mut reader,
            &mut write_half,
            &format!("RCPT TO:<{email}>"),
            "250",
        )
        .await?;
        command(&mut reader, &mut write_half, "DATA", "354").await?;
        write_half.write_all(body.as_bytes()).await?;
        command(&mut reader, &mut write_half, ".", "250").await?;
        let _ = command(&mut reader, &mut write_half, "QUIT", "221").await;
        Ok(())
    }
}

async fn expect(
    reader: &mut BufReader<tokio::net::tcp::OwnedReadHalf>,
    code: &str,
) -> std::io::Result<()> {
    let mut line = String::new();
    reader.read_line(&mut line).await?;
    if line.starts_with(code) {
        // Drain multi-line replies ("250-..." until "250 ...").
        while line.len() > 3 && line.as_bytes().get(3) == Some(&b'-') {
            line.clear();
            reader.read_line(&mut line).await?;
        }
        Ok(())
    } else {
        Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "unexpected SMTP reply",
        ))
    }
}

async fn command(
    reader: &mut BufReader<tokio::net::tcp::OwnedReadHalf>,
    writer: &mut tokio::net::tcp::OwnedWriteHalf,
    command: &str,
    expect_code: &str,
) -> std::io::Result<()> {
    writer.write_all(command.as_bytes()).await?;
    writer.write_all(b"\r\n").await?;
    expect(reader, expect_code).await
}
