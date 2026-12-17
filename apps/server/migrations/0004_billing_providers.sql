-- #49/#50: real billing providers (Stripe/Paddle/VietQR) alongside mock.
-- New columns only; 0001-0003 are untouched. Amounts come from env price
-- config at checkout time (seed prices are assumed, not final).
ALTER TABLE checkout_sessions ADD COLUMN amount BIGINT;
ALTER TABLE checkout_sessions ADD COLUMN currency TEXT;
ALTER TABLE checkout_sessions ADD COLUMN provider_ref TEXT;
ALTER TABLE checkout_sessions ADD COLUMN checkout_url TEXT;
ALTER TABLE checkout_sessions ADD COLUMN payment_ref TEXT;
ALTER TABLE checkout_sessions ADD COLUMN expires_at TIMESTAMPTZ;
CREATE INDEX checkout_sessions_provider_ref_idx
    ON checkout_sessions(provider, provider_ref);
CREATE UNIQUE INDEX checkout_sessions_payment_ref_idx
    ON checkout_sessions(payment_ref) WHERE payment_ref IS NOT NULL;

ALTER TABLE billing_receipts ADD COLUMN provider_ref TEXT;
CREATE UNIQUE INDEX billing_receipts_provider_ref_idx
    ON billing_receipts(provider, provider_ref) WHERE provider_ref IS NOT NULL;

CREATE INDEX subscriptions_provider_ref_idx
    ON subscriptions(provider, provider_ref);
