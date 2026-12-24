-- Usage per user for the admin console (spec 14-admin UC-31), kept 90 days.
-- Counters only: no path, IP, device, time of day or content.
CREATE TABLE api_usage_daily (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    usage_date DATE NOT NULL,
    requests BIGINT NOT NULL CHECK (requests >= 0),
    server_errors BIGINT NOT NULL CHECK (server_errors >= 0),
    rate_limited BIGINT NOT NULL CHECK (rate_limited >= 0),
    PRIMARY KEY (user_id, usage_date)
);
CREATE INDEX idx_api_usage_daily_date ON api_usage_daily(usage_date);

-- Older rows without a job or analysis cannot be attributed and keep a null user.
ALTER TABLE ai_usage_records ADD COLUMN user_id UUID REFERENCES users(id) ON DELETE CASCADE;
UPDATE ai_usage_records u SET user_id = j.user_id FROM ai_jobs j WHERE j.id = u.job_id;
UPDATE ai_usage_records u SET user_id = a.user_id FROM ai_analyses a WHERE a.id = u.analysis_id AND u.user_id IS NULL;
CREATE INDEX idx_ai_usage_user_time ON ai_usage_records(user_id, created_at);

INSERT INTO permissions (id, code, description, created_at) VALUES
 ('01990000-0000-7000-8000-000000000111', 'usage:read', 'Read API and AI usage per user account', CURRENT_TIMESTAMP);
INSERT INTO role_permissions (role_id, permission_id, created_at)
SELECT r.id, p.id, CURRENT_TIMESTAMP FROM roles r CROSS JOIN permissions p
WHERE r.code = 'SYSTEM_ADMIN' AND p.code = 'usage:read'
ON CONFLICT DO NOTHING;

-- ADR-0008: the backend is the only data API.
REVOKE ALL PRIVILEGES ON TABLE api_usage_daily FROM PUBLIC;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL PRIVILEGES ON TABLE api_usage_daily FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL PRIVILEGES ON TABLE api_usage_daily FROM authenticated;
    END IF;
END $$;
ALTER TABLE api_usage_daily ENABLE ROW LEVEL SECURITY;
