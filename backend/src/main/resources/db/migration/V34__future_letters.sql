-- Letters a user writes to their future self (spec 16-keepsakes UC-18). Title and body are encrypted.
CREATE TABLE future_letters (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    encrypted_title BYTEA,
    title_iv BYTEA,
    title_wrapped_key BYTEA,
    title_key_version VARCHAR(64),
    encrypted_body BYTEA NOT NULL,
    body_iv BYTEA NOT NULL,
    body_wrapped_key BYTEA NOT NULL,
    body_key_version VARCHAR(64) NOT NULL,
    -- NULL means the letter can be opened at any time.
    open_on DATE,
    opened_at TIMESTAMPTZ,
    due_card_dismissed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    row_version BIGINT NOT NULL DEFAULT 0 CHECK (row_version >= 0),
    CONSTRAINT chk_future_letters_title CHECK (
        num_nulls(encrypted_title, title_iv, title_wrapped_key, title_key_version) IN (0, 4))
);
CREATE INDEX idx_future_letters_user ON future_letters(user_id, created_at DESC, id DESC);

-- One row per user who changed a default.
CREATE TABLE keepsake_settings (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    letter_due_card BOOLEAN NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);

-- ADR-0008: the backend is the only data API.
REVOKE ALL PRIVILEGES ON TABLE future_letters, keepsake_settings FROM PUBLIC;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL PRIVILEGES ON TABLE future_letters, keepsake_settings FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL PRIVILEGES ON TABLE future_letters, keepsake_settings FROM authenticated;
    END IF;
END $$;
ALTER TABLE future_letters ENABLE ROW LEVEL SECURITY;
ALTER TABLE keepsake_settings ENABLE ROW LEVEL SECURITY;
