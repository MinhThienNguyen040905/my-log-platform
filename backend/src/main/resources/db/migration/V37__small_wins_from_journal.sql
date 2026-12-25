-- Small wins shown from the journal (spec 16-keepsakes UC-19, stage 2). No row in user_consents means off.
ALTER TABLE user_consents DROP CONSTRAINT user_consents_consent_type_check;
ALTER TABLE user_consents ADD CONSTRAINT user_consents_consent_type_check
    CHECK (consent_type IN ('TERMS', 'PRIVACY', 'AI_PROCESSING', 'ANALYTICS', 'MODEL_TRAINING', 'THINKING_PATTERNS',
        'SMALL_WINS'));

-- JOURNAL: a sentence copied word for word from version source_version of the linked entry.
-- It becomes USER as soon as the user edits it.
ALTER TABLE small_wins ADD COLUMN source VARCHAR(10) NOT NULL DEFAULT 'USER' CHECK (source IN ('USER', 'JOURNAL'));
ALTER TABLE small_wins ADD COLUMN source_version INTEGER;
ALTER TABLE small_wins ADD CONSTRAINT small_wins_source_version_check
    CHECK ((source = 'JOURNAL') = (source_version IS NOT NULL));
CREATE UNIQUE INDEX uq_small_wins_journal ON small_wins(journal_entry_id) WHERE source = 'JOURNAL';

-- Which entry version was read. CLOSED: the user edited or deleted what was found, so the entry is not read again.
CREATE TABLE small_win_readings (
    journal_entry_id UUID PRIMARY KEY REFERENCES journal_entries(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content_version INTEGER NOT NULL CHECK (content_version > 0),
    status VARCHAR(10) NOT NULL CHECK (status IN ('READING', 'DONE', 'CLOSED')),
    attempts INTEGER NOT NULL CHECK (attempts > 0),
    next_attempt_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_small_win_readings_user ON small_win_readings(user_id);

-- ADR-0008: the backend is the only data API.
REVOKE ALL PRIVILEGES ON TABLE small_win_readings FROM PUBLIC;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL PRIVILEGES ON TABLE small_win_readings FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL PRIVILEGES ON TABLE small_win_readings FROM authenticated;
    END IF;
END $$;
ALTER TABLE small_win_readings ENABLE ROW LEVEL SECURITY;
