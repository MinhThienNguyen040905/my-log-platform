-- Reflection journey (spec/15-reflection-journey.md §7.2): topics per entry, persistent topic groups that are
-- only ever merged, and card types EMOTION_LINK / FADED on the thinking-pattern card table of V22.
-- Subjects, quotes and group names are the user's own words and are encrypted by the application.

-- The journey reader stores the whole-entry valence next to the extraction. topics_stored is false when the
-- entry was read without journey consent (topics not kept), so they can be read again after consent returns.
ALTER TABLE entry_pattern_extractions
    ADD COLUMN entry_valence SMALLINT CHECK (entry_valence BETWEEN -2 AND 2),
    ADD COLUMN topics_stored BOOLEAN NOT NULL DEFAULT false;

-- A persistent topic group. Groups are merged (status MERGED, pointing at the group that absorbed them), never
-- split. The name is encrypted; a merged group goes with the group it was merged into.
CREATE TABLE topic_groups (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    encrypted_name BYTEA NOT NULL,
    name_iv BYTEA NOT NULL,
    name_wrapped_key BYTEA NOT NULL,
    name_key_version VARCHAR(32) NOT NULL,
    status VARCHAR(16) NOT NULL CHECK (status IN ('ACTIVE', 'MERGED')),
    merged_into_id UUID REFERENCES topic_groups(id) ON DELETE CASCADE,
    merged_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    CHECK ((status = 'MERGED') = (merged_into_id IS NOT NULL)),
    CHECK ((merged_into_id IS NULL) = (merged_at IS NULL)),
    CHECK (merged_into_id IS NULL OR merged_into_id <> id)
);
CREATE INDEX idx_topic_groups_user ON topic_groups(user_id, status, created_at);
CREATE INDEX idx_topic_groups_merged_into ON topic_groups(merged_into_id) WHERE merged_into_id IS NOT NULL;

-- One topic of one entry. subject_hmac is a keyed hash of the normalized subject for exact-match lookup without
-- decrypting. origin_group_id is the group the topic was first placed in; group_id follows merges (null until
-- the weekly grouping run). The embedding is bge-m3 over "subject: quote". The quote is null when the reader's
-- quote was not word for word in the entry: the topic still counts, there is just nothing to show.
CREATE TABLE entry_topic_signals (
    id UUID PRIMARY KEY,
    extraction_id UUID NOT NULL REFERENCES entry_pattern_extractions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
    position SMALLINT NOT NULL CHECK (position BETWEEN 0 AND 9),
    valence SMALLINT NOT NULL CHECK (valence BETWEEN -2 AND 2),
    encrypted_subject BYTEA NOT NULL,
    subject_iv BYTEA NOT NULL,
    subject_wrapped_key BYTEA NOT NULL,
    subject_key_version VARCHAR(32) NOT NULL,
    subject_hmac BYTEA NOT NULL,
    encrypted_quote BYTEA,
    quote_iv BYTEA,
    quote_wrapped_key BYTEA,
    quote_key_version VARCHAR(32),
    origin_group_id UUID REFERENCES topic_groups(id) ON DELETE SET NULL,
    group_id UUID REFERENCES topic_groups(id) ON DELETE SET NULL,
    embedding vector(1024),
    created_at TIMESTAMPTZ NOT NULL,
    UNIQUE (extraction_id, position),
    CHECK ((encrypted_quote IS NULL) = (quote_iv IS NULL)
        AND (encrypted_quote IS NULL) = (quote_wrapped_key IS NULL)
        AND (encrypted_quote IS NULL) = (quote_key_version IS NULL))
);
CREATE INDEX idx_entry_topic_signals_user_group ON entry_topic_signals(user_id, group_id);
CREATE INDEX idx_entry_topic_signals_user_subject ON entry_topic_signals(user_id, subject_hmac);
CREATE INDEX idx_entry_topic_signals_entry ON entry_topic_signals(journal_entry_id);
CREATE INDEX idx_entry_topic_signals_group ON entry_topic_signals(group_id) WHERE group_id IS NOT NULL;
CREATE INDEX idx_entry_topic_signals_origin ON entry_topic_signals(origin_group_id) WHERE origin_group_id IS NOT NULL;

-- Merge and rename history, dated by the user's local night, so card rules can see groups as they were.
CREATE TABLE topic_group_events (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    group_id UUID NOT NULL REFERENCES topic_groups(id) ON DELETE CASCADE,
    event_type VARCHAR(16) NOT NULL CHECK (event_type IN ('MERGE', 'RENAME')),
    target_group_id UUID REFERENCES topic_groups(id) ON DELETE CASCADE,
    effective_on DATE NOT NULL,
    encrypted_old_name BYTEA,
    old_name_iv BYTEA,
    old_name_wrapped_key BYTEA,
    old_name_key_version VARCHAR(32),
    created_at TIMESTAMPTZ NOT NULL,
    CHECK ((event_type = 'MERGE') = (target_group_id IS NOT NULL)),
    CHECK (target_group_id IS NULL OR target_group_id <> group_id),
    CHECK ((event_type = 'RENAME') = (encrypted_old_name IS NOT NULL)),
    CHECK ((encrypted_old_name IS NULL) = (old_name_iv IS NULL)
        AND (encrypted_old_name IS NULL) = (old_name_wrapped_key IS NULL)
        AND (encrypted_old_name IS NULL) = (old_name_key_version IS NULL))
);
CREATE INDEX idx_topic_group_events_user ON topic_group_events(user_id, effective_on, created_at);
CREATE INDEX idx_topic_group_events_group ON topic_group_events(group_id);
CREATE INDEX idx_topic_group_events_target ON topic_group_events(target_group_id) WHERE target_group_id IS NOT NULL;

-- Provider answer for a FADED candidate, keyed by the group's last mention; asked again after 7 days.
CREATE TABLE faded_checks (
    group_id UUID NOT NULL REFERENCES topic_groups(id) ON DELETE CASCADE,
    last_mention_on DATE NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    checked_on DATE NOT NULL,
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('ROUTINE', 'EVENT')),
    still_mentioned BOOLEAN NOT NULL,
    prompt_version VARCHAR(40) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (group_id, last_mention_on)
);
CREATE INDEX idx_faded_checks_user ON faded_checks(user_id);

-- Cards: THINKING (V22 behaviour), EMOTION_LINK (a topic group with a mood direction) and FADED (a positive
-- topic that went quiet). The topic label is the display name at creation and does not follow renames.
-- topic_group_id becomes null when the user's topic data is deleted after journey consent is withdrawn; the
-- card stays hidden with its feedback and plan.
ALTER TABLE pattern_recognitions
    ADD COLUMN card_type VARCHAR(16) NOT NULL DEFAULT 'THINKING'
        CHECK (card_type IN ('THINKING', 'EMOTION_LINK', 'FADED')),
    ADD COLUMN direction VARCHAR(8) CHECK (direction IN ('NEG', 'POS')),
    ADD COLUMN topic_group_id UUID REFERENCES topic_groups(id) ON DELETE SET NULL,
    ADD COLUMN encrypted_topic_label BYTEA,
    ADD COLUMN topic_label_iv BYTEA,
    ADD COLUMN topic_label_wrapped_key BYTEA,
    ADD COLUMN topic_label_key_version VARCHAR(32),
    ADD COLUMN hit_count INTEGER CHECK (hit_count >= 0),
    ADD COLUMN base_rate NUMERIC(5,4) CHECK (base_rate BETWEEN 0 AND 1),
    ADD COLUMN silence_days INTEGER CHECK (silence_days >= 0);
ALTER TABLE pattern_recognitions ALTER COLUMN pattern_code DROP NOT NULL;
ALTER TABLE pattern_recognitions ALTER COLUMN average_confidence DROP NOT NULL;
ALTER TABLE pattern_recognitions ADD CONSTRAINT pattern_recognitions_code_confidence_check
    CHECK ((pattern_code IS NULL) = (average_confidence IS NULL));
ALTER TABLE pattern_recognitions ADD CONSTRAINT pattern_recognitions_topic_label_check
    CHECK ((encrypted_topic_label IS NULL) = (topic_label_iv IS NULL)
        AND (encrypted_topic_label IS NULL) = (topic_label_wrapped_key IS NULL)
        AND (encrypted_topic_label IS NULL) = (topic_label_key_version IS NULL));
ALTER TABLE pattern_recognitions ADD CONSTRAINT pattern_recognitions_card_fields_check CHECK (
    (card_type = 'THINKING' AND pattern_code IS NOT NULL AND direction IS NULL AND topic_group_id IS NULL
        AND encrypted_topic_label IS NULL AND silence_days IS NULL)
    OR (card_type = 'EMOTION_LINK' AND direction IS NOT NULL AND encrypted_topic_label IS NOT NULL
        AND hit_count IS NOT NULL AND (pattern_code IS NULL OR direction = 'NEG') AND silence_days IS NULL)
    OR (card_type = 'FADED' AND direction IS NULL AND pattern_code IS NULL AND encrypted_topic_label IS NOT NULL
        AND silence_days IS NOT NULL));
-- One live card per thinking-pattern code (any card type) and one per topic group.
DROP INDEX uq_pattern_recognitions_active;
CREATE UNIQUE INDEX uq_pattern_recognitions_active_code ON pattern_recognitions(user_id, pattern_code)
    WHERE status = 'ACTIVE' AND pattern_code IS NOT NULL;
CREATE UNIQUE INDEX uq_pattern_recognitions_active_group ON pattern_recognitions(user_id, topic_group_id)
    WHERE status = 'ACTIVE' AND topic_group_id IS NOT NULL;
CREATE INDEX idx_pattern_recognitions_group ON pattern_recognitions(topic_group_id) WHERE topic_group_id IS NOT NULL;

-- Topic signals a card is based on. Deleting an entry removes its topic signals and with them this evidence.
CREATE TABLE pattern_recognition_topic_evidence (
    recognition_id UUID NOT NULL REFERENCES pattern_recognitions(id) ON DELETE CASCADE,
    topic_signal_id UUID NOT NULL REFERENCES entry_topic_signals(id) ON DELETE CASCADE,
    shown_as_quote BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY (recognition_id, topic_signal_id)
);
CREATE INDEX idx_pattern_recognition_topic_evidence_signal ON pattern_recognition_topic_evidence(topic_signal_id);

-- Latest follow-up result of a card with a plan, recomputed nightly; final once 28 days have passed.
CREATE TABLE pattern_recognition_progress (
    recognition_id UUID PRIMARY KEY REFERENCES pattern_recognitions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    checked_on DATE NOT NULL,
    verdict VARCHAR(16) NOT NULL CHECK (verdict IN ('TOT_LEN', 'CHUA_DOI', 'CHUA_DU')),
    before_hits INTEGER NOT NULL CHECK (before_hits >= 0),
    before_total INTEGER NOT NULL CHECK (before_total >= before_hits),
    after_hits INTEGER NOT NULL CHECK (after_hits >= 0),
    after_total INTEGER NOT NULL CHECK (after_total >= after_hits),
    p_value NUMERIC(7,6) CHECK (p_value BETWEEN 0 AND 1),
    final BOOLEAN NOT NULL DEFAULT false,
    updated_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_pattern_recognition_progress_user ON pattern_recognition_progress(user_id);

-- ADR-0008: the backend is the only data API.
REVOKE ALL PRIVILEGES ON TABLE topic_groups, entry_topic_signals, topic_group_events, faded_checks,
    pattern_recognition_topic_evidence, pattern_recognition_progress FROM PUBLIC;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL PRIVILEGES ON TABLE topic_groups, entry_topic_signals, topic_group_events, faded_checks,
            pattern_recognition_topic_evidence, pattern_recognition_progress FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL PRIVILEGES ON TABLE topic_groups, entry_topic_signals, topic_group_events, faded_checks,
            pattern_recognition_topic_evidence, pattern_recognition_progress FROM authenticated;
    END IF;
END $$;
ALTER TABLE topic_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE entry_topic_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE topic_group_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE faded_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE pattern_recognition_topic_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE pattern_recognition_progress ENABLE ROW LEVEL SECURITY;
