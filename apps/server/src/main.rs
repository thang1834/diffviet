//! DiffViet phase-3 server entry point. Configuration is fail-fast from the
//! environment; see README.md in this directory for every variable.

use std::net::SocketAddr;
use std::time::Duration;

use chrono::Utc;
use diffviet_server::config::Config;
use diffviet_server::{build_app, AppState};

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();

    let config = match Config::from_env() {
        Ok(config) => config,
        Err(message) => {
            eprintln!("configuration error: {message}");
            std::process::exit(2);
        }
    };
    let addr: SocketAddr = format!("{}:{}", config.host, config.port)
        .parse()
        .unwrap_or_else(|_| {
            eprintln!("configuration error: HOST/PORT is not a valid socket address");
            std::process::exit(2);
        });
    let cleanup_interval = config.cleanup_interval_secs;
    let state = match AppState::from_config(config).await {
        Ok(state) => state,
        Err(err) => {
            eprintln!("startup error: {}", err.message);
            std::process::exit(2);
        }
    };

    // Background cleanup: hard-delete expired shares (blob included),
    // expired sessions and expired auth tokens. Idempotent by design.
    if cleanup_interval > 0 {
        let store = state.store.clone();
        tokio::spawn(async move {
            let mut ticker = tokio::time::interval(Duration::from_secs(cleanup_interval));
            ticker.tick().await; // skip the immediate first tick
            loop {
                ticker.tick().await;
                match store.cleanup_expired(Utc::now()).await {
                    Ok(counts) => {
                        if counts.shares_deleted
                            + counts.sessions_deleted
                            + counts.auth_tokens_deleted
                            > 0
                        {
                            tracing::info!(
                                shares_deleted = counts.shares_deleted,
                                sessions_deleted = counts.sessions_deleted,
                                auth_tokens_deleted = counts.auth_tokens_deleted,
                                "expired data cleanup finished"
                            );
                        }
                    }
                    Err(err) => {
                        tracing::error!(code = err.code, "expired data cleanup failed");
                    }
                }
            }
        });
    }

    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .unwrap_or_else(|err| {
            eprintln!("cannot bind {addr}: {err}");
            std::process::exit(2);
        });
    tracing::info!(%addr, "diffviet-server listening");
    axum::serve(
        listener,
        build_app(state).into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
    .expect("server error");
}
