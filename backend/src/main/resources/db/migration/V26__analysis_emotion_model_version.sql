-- Internal emotion classifier (spec 05 §5, ADR-0012): which model produced analysis_emotions of a result.
-- NULL means the emotions came from the journal analysis provider.
ALTER TABLE ai_analyses ADD COLUMN emotion_model_version VARCHAR(80)
    CHECK (emotion_model_version ~ '^[A-Za-z0-9._:-]{1,80}$');
