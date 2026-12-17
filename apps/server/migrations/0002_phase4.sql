-- DiffViet phase 4 schema: teams, API keys, webhooks, profiles, usage,
-- audit. Domain records are JSONB documents owned by the phase-4 module;
-- secret values are stored only as hashes inside `data`, and no plaintext
-- diff content is ever stored (public API diff is computed and discarded).

ALTER TABLE shares ADD COLUMN workspace_id UUID;
ALTER TABLE shares ADD COLUMN visibility TEXT NOT NULL DEFAULT 'link'
    CHECK (visibility IN ('link', 'team'));
CREATE INDEX shares_workspace_idx ON shares(workspace_id);

CREATE TABLE teams (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE team_members (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX team_members_team_idx ON team_members ((data->>'teamId'));
CREATE INDEX team_members_account_idx ON team_members ((data->>'accountId'));
CREATE TABLE team_invitations (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX team_invitations_team_idx ON team_invitations ((data->>'teamId'));
CREATE TABLE api_keys (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX api_keys_owner_idx ON api_keys ((data->>'ownerId'));
CREATE TABLE webhooks (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE webhook_deliveries (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX webhook_deliveries_hook_idx ON webhook_deliveries ((data->>'webhookId'));
CREATE TABLE share_grants (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX share_grants_share_idx ON share_grants ((data->>'shareId'));
CREATE INDEX share_grants_team_idx ON share_grants ((data->>'teamId'));
CREATE TABLE comparison_profiles (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX comparison_profiles_team_idx ON comparison_profiles ((data->>'teamId'));
CREATE TABLE usage_records (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX usage_records_team_idx ON usage_records ((data->>'teamId'));
CREATE INDEX usage_records_key_idx ON usage_records ((data->>'apiKeyId'));
CREATE TABLE audit_logs (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE oidc_states (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE account_limits (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
