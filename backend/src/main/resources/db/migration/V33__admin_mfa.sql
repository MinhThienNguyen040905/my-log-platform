-- Second factor for administrators (spec 14-admin UC-32). One authenticator per account.
-- The pending secret waits for its first valid code; until then the active one keeps working.
CREATE TABLE admin_mfa (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    secret_ciphertext BYTEA,
    secret_iv BYTEA,
    secret_wrapped_key BYTEA,
    secret_key_version VARCHAR(64),
    enabled_at TIMESTAMPTZ,
    last_used_step BIGINT,
    pending_ciphertext BYTEA,
    pending_iv BYTEA,
    pending_wrapped_key BYTEA,
    pending_key_version VARCHAR(64),
    pending_expires_at TIMESTAMPTZ,
    CONSTRAINT chk_admin_mfa_secret CHECK (
        num_nulls(secret_ciphertext, secret_iv, secret_wrapped_key, secret_key_version, enabled_at, last_used_step) IN (0, 6)),
    CONSTRAINT chk_admin_mfa_pending CHECK (
        num_nulls(pending_ciphertext, pending_iv, pending_wrapped_key, pending_key_version, pending_expires_at) IN (0, 5))
);

CREATE TABLE admin_mfa_recovery_codes (
    user_id UUID NOT NULL REFERENCES admin_mfa(user_id) ON DELETE CASCADE,
    code_hash BYTEA NOT NULL,
    used_at TIMESTAMPTZ,
    PRIMARY KEY (user_id, code_hash)
);

-- When this sign-in last proved the second factor. Admin permissions follow the session, not the account.
ALTER TABLE auth_sessions ADD COLUMN mfa_verified_at TIMESTAMPTZ;

-- ADR-0008: the backend is the only data API.
REVOKE ALL PRIVILEGES ON TABLE admin_mfa, admin_mfa_recovery_codes FROM PUBLIC;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL PRIVILEGES ON TABLE admin_mfa, admin_mfa_recovery_codes FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL PRIVILEGES ON TABLE admin_mfa, admin_mfa_recovery_codes FROM authenticated;
    END IF;
END $$;
ALTER TABLE admin_mfa ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_mfa_recovery_codes ENABLE ROW LEVEL SECURITY;
