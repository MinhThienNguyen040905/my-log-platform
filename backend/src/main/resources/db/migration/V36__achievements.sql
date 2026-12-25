-- Achievements a user has earned and the reason they started writing (spec 16-keepsakes UC-33).
CREATE TABLE user_achievements (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code VARCHAR(32) NOT NULL,
    -- The day the threshold was reached, not the day it was recorded.
    earned_on DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (user_id, code)
);

ALTER TABLE keepsake_settings
    ADD COLUMN encrypted_motivation BYTEA,
    ADD COLUMN motivation_iv BYTEA,
    ADD COLUMN motivation_wrapped_key BYTEA,
    ADD COLUMN motivation_key_version VARCHAR(64),
    ADD COLUMN motivation_version BIGINT NOT NULL DEFAULT 0 CHECK (motivation_version >= 0),
    ADD CONSTRAINT chk_keepsake_settings_motivation CHECK (
        num_nulls(encrypted_motivation, motivation_iv, motivation_wrapped_key, motivation_key_version) IN (0, 4));

-- ADR-0008: the backend is the only data API.
REVOKE ALL PRIVILEGES ON TABLE user_achievements FROM PUBLIC;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL PRIVILEGES ON TABLE user_achievements FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL PRIVILEGES ON TABLE user_achievements FROM authenticated;
    END IF;
END $$;
ALTER TABLE user_achievements ENABLE ROW LEVEL SECURITY;
