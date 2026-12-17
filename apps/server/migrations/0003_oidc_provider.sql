-- OIDC SSO (#61): identities from a generic OIDC issuer are stored with
-- provider = 'oidc:<issuer>' so subjects from different issuers can never
-- collide. Relax the original google/github-only check accordingly.
ALTER TABLE oauth_identities DROP CONSTRAINT oauth_identities_provider_check;
ALTER TABLE oauth_identities ADD CONSTRAINT oauth_identities_provider_check
    CHECK (provider IN ('google', 'github') OR provider LIKE 'oidc:%');
