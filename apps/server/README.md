# DiffViet server (phase 3)

Rust Axum + Tokio + sqlx/PostgreSQL modular monolith: `identity`, `share`,
`history`, `billing`, `platform`. The server only stores accounts,
metadata and **client-encrypted blobs** — never plaintext diff content or
share decryption keys (those stay in the URL fragment).

## Run locally

```bash
export PATH="$HOME/.cargo/bin:$PATH"
cd apps/server
cargo run            # in-memory store, dev mail outbox, http://127.0.0.1:8080
curl localhost:8080/api/v1/health
curl localhost:8080/api/v1/version
```

With PostgreSQL (migrations in `migrations/` run on startup):

```bash
DATABASE_URL=postgres://user:pass@localhost:5432/diffviet cargo run
```

Without `DATABASE_URL` the server uses an in-memory store and logs a loud
warning; data does not survive a restart. That mode is for dev/tests only.

## Configuration (environment, fail-fast)

| Variable | Default | Notes |
|---|---|---|
| `HOST` / `BACKEND_HOST` | `127.0.0.1` | bind host |
| `PORT` / `BACKEND_PORT` | `8080` | bind port |
| `APP_ENV` | `development` | `development` \| `test` \| `production` |
| `DATABASE_URL` | unset | unset = in-memory store + warning |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:3000` | comma list, `*` rejected (credentials on) |
| `COOKIE_SECURE` | true in production | |
| `ACCESS_TTL_SECS` / `ACCESS_TTL` | `900` | access token lifetime |
| `REFRESH_TTL_SECS` / `REFRESH_TTL` | `2592000` | refresh token lifetime |
| `SHARE_DEFAULT_EXPIRY_DAYS` | `7` | **undecided assumption**, 1..=90 |
| `MAIL_PROVIDER` | `dev` | `dev` \| `smtp`; dev is rejected in production |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_USERNAME`, `SMTP_PASSWORD` | — | required when `MAIL_PROVIDER=smtp` (host+from) |
| `OAUTH_GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI` | unset | any missing = Google login disabled (503) |
| `OAUTH_GITHUB_CLIENT_ID/SECRET/REDIRECT_URI` | unset | any missing = GitHub login disabled (503) |
| `OAUTH_SUCCESS_REDIRECT` | unset | optional web URL to 302 to after OAuth |
| `PAYMENT_PROVIDERS` | unset | comma list `mock,stripe,paddle,vietqr`; a provider also needs its credentials below, missing key = off. Legacy `PAYMENT_PROVIDER` still works |
| `BILLING_PRICE_{PRO,TEAM}_{VND,USD_CENTS}` | 79000/119000 VND, 500/1000 cents | **assumed seed prices, not final** — edit via env |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | unset | both required to enable Stripe Checkout |
| `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `PADDLE_PRICE_{PRO,TEAM}_ID` | unset | all required to enable Paddle |
| `VIETQR_BANK_BIN`, `VIETQR_ACCOUNT_NO`, `VIETQR_ACCOUNT_NAME` | unset | all required to enable VietQR; optional `VIETQR_WEBHOOK_SECRET`, `BILLING_ADMIN_TOKEN` |
| `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL` | unset | `openai`\|`gemini`; all three required, off by default. `AI_BASE_URL`, `AI_MAX_INPUT_CHARS`, `AI_RATE_LIMIT` optional |
| `ADMIN_CLEANUP_TOKEN` | unset | enables `POST /api/v1/admin/cleanup-expired` (`X-Admin-Token` header) |
| `BODY_LIMIT_BYTES` | `16777216` | request body cap |
| `CLEANUP_INTERVAL_SECS` | `3600` | background expired-data cleanup, `0` disables |
| `QUOTA_{FREE,PRO,TEAM}_SHARE_MAX_COUNT` | 10 / 200 / 1000 | **undecided assumptions** |
| `QUOTA_{FREE,PRO,TEAM}_SHARE_MAX_BLOB_BYTES` | 1 MiB / 10 MiB / 10 MiB | undecided |
| `QUOTA_{FREE,PRO,TEAM}_HISTORY_MAX_COUNT` | 50 / 1000 / 5000 | undecided |
| `QUOTA_{FREE,PRO,TEAM}_HISTORY_MAX_BLOB_BYTES` | 1 MiB / 10 MiB / 10 MiB | undecided |
| `AUTH_RATE_LIMIT`, `AUTH_RATE_WINDOW_SECS` | 60 / 900 | per IP+subject |
| `SHARE_CREATE_RATE_LIMIT` | 60 | per account per hour |
| `COMMENT_RATE_LIMIT` | 60 | per IP+share per hour |
| `SHARE_VIEW_RATE_LIMIT` | 300 | per IP+share per hour |

Prices are **assumed seed values, not final pricing**:
`GET /api/v1/billing/plans` returns env-configured prices with
`priceStatus: "assumed_configurable_not_final"` plus the enabled
provider list. Receipts carry the amount/currency charged at checkout.

## Auth model

- Argon2id password hashing; opaque session tokens stored only as SHA-256
  hashes. Cookies: `dv_access` + `dv_refresh` (HttpOnly) and readable
  `dv_csrf`. Mutating cookie-authenticated requests need header
  `X-CSRF-Token` matching the cookie (register/login/verify/reset/OAuth
  callback exempt; refresh requires it). `Authorization: Bearer <access>`
  is accepted instead of the cookie and needs no CSRF token.
- Refresh tokens rotate; reusing a rotated token revokes the whole
  session family (`refresh_token_reuse_detected`).
- Email verification / password reset tokens are hashed, expiring,
  single-use. In `APP_ENV=development` only, responses include
  `devVerificationToken` / `devResetToken` and `GET /api/v1/dev/outbox`
  lists queued mail. Production never exposes tokens.
- Login errors never reveal which field was wrong.

## API surface (`/api/v1`)

- Platform: `GET health`, `GET version`, `GET dev/outbox` (dev only),
  `POST admin/cleanup-expired`.
- Identity: `POST auth/register|login|logout|refresh`,
  `POST|GET auth/verify-email`, `POST auth/verify-email/resend`,
  `POST auth/password-reset`, `POST auth/password-reset/confirm`,
  `GET auth/oauth/providers`, `GET auth/oauth/{google,github}/start`
  (state + PKCE S256), `GET auth/oauth/callback` (verified-email policy),
  `GET|PATCH profile`, `PATCH profile/settings`, `GET sync`.
- Shares: `POST|GET shares`, `GET|PATCH|DELETE shares/{id}`
  (`X-Share-Password` header gate), `GET|POST shares/{id}/comments`,
  `DELETE shares/{id}/comments/{commentId}` (share owner only).
- History: `GET|POST history`, `GET|PATCH|DELETE history/{id}`,
  `GET|POST history/folders`, `DELETE history/folders/{id}`.
- Billing: `GET billing/plans`, `GET|PATCH billing/subscription`,
  `POST billing/subscription/cancel`, `POST billing/checkout`,
  `GET billing/checkout/{id}`, `POST billing/checkout/{id}/confirm`
  (mock dev only), `GET billing/receipts`, `POST billing/webhook`
  (mock dev), `POST billing/webhook/{stripe,paddle,vietqr}` (signed,
  replay-windowed, idempotent), `POST billing/vietqr/confirm` (admin).
- AI: `GET ai/status`, `POST ai/summarize` (per-request consent
  enforced server-side, auth required, payload capped).

Errors always use `{ "error": { "code", "message", "request_id" } }` with
stable snake_case codes (see `docs/03-backend-data/api-error-codes.md` plus
phase-3 additions such as `email_not_verified`, `share_password_invalid`,
`share_view_limit_reached`, `version_conflict`, `oauth_not_configured`,
`billing_not_configured`).

## Tests

```bash
cargo fmt
cargo clippy --all-targets -- -D warnings
cargo test                                   # in-memory integration tests
TEST_DATABASE_URL=postgres://... cargo test  # + PostgreSQL store test
```

## Not yet verified against real providers

- **OAuth**: the Google/GitHub authorization-code flow (state + PKCE,
  token exchange, userinfo, verified-email linking policy) is covered
  against a local mock provider but has not been exercised against
  real provider credentials. Endpoint URLs can be overridden with
  `OAUTH_{GOOGLE,GITHUB}_{AUTHORIZE,TOKEN,USERINFO}_URL` for mock testing.
- **Email**: `MAIL_PROVIDER=dev` is an in-memory outbox. `smtp` speaks
  plain SMTP (optional AUTH LOGIN, **no STARTTLS yet**) to a configured
  relay such as mailpit/an internal relay; public-provider delivery is
  unverified.
- **Payments**: Stripe Checkout, Paddle Billing and VietQR (unique
  reconciliation content + EMVCo payload, admin/HMAC-webhook confirm)
  are implemented with signed, idempotent webhooks and covered against
  local mock servers with real HMAC fixtures; none has run against a
  live provider account. Seed prices are assumed, not final. Refund
  policy/flow is not implemented.
- **AI**: OpenAI-compatible + Gemini summary with per-request consent
  is covered against local mock servers; no live provider key has been
  exercised.
- **Rate limiting** is in-memory per process and keys on the first
  `X-Forwarded-For` hop when present; a deployment behind a proxy must
  strip/overwrite that header at the edge.
