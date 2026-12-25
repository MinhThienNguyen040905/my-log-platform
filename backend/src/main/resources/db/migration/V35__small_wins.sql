-- Small wins a user notes for themselves (spec 16-keepsakes UC-19). The text is encrypted.
CREATE TABLE small_wins (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    encrypted_text BYTEA NOT NULL,
    text_iv BYTEA NOT NULL,
    text_wrapped_key BYTEA NOT NULL,
    text_key_version VARCHAR(64) NOT NULL,
    occurred_on DATE NOT NULL,
    -- The note outlives the journal entry it was linked to.
    journal_entry_id UUID REFERENCES journal_entries(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    row_version BIGINT NOT NULL DEFAULT 0 CHECK (row_version >= 0)
);
CREATE INDEX idx_small_wins_user ON small_wins(user_id, occurred_on DESC, id DESC);
CREATE INDEX idx_small_wins_entry ON small_wins(journal_entry_id) WHERE journal_entry_id IS NOT NULL;

-- ADR-0008: the backend is the only data API.
REVOKE ALL PRIVILEGES ON TABLE small_wins FROM PUBLIC;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL PRIVILEGES ON TABLE small_wins FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL PRIVILEGES ON TABLE small_wins FROM authenticated;
    END IF;
END $$;
ALTER TABLE small_wins ENABLE ROW LEVEL SECURITY;
