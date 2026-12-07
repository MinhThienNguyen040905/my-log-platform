CREATE TABLE profile_avatar_assets (
    id UUID PRIMARY KEY,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    public_id VARCHAR(255) NOT NULL UNIQUE,
    state VARCHAR(24) NOT NULL CHECK (state IN ('UPLOADING','ACTIVE','DELETE_PENDING','DELETING')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    available_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_profile_avatar_assets_owner ON profile_avatar_assets(user_id);
CREATE INDEX idx_profile_avatar_assets_cleanup ON profile_avatar_assets(available_at)
    WHERE state <> 'ACTIVE' OR user_id IS NULL;

REVOKE ALL PRIVILEGES ON TABLE profile_avatar_assets FROM PUBLIC;
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL PRIVILEGES ON TABLE profile_avatar_assets FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL PRIVILEGES ON TABLE profile_avatar_assets FROM authenticated;
    END IF;
END $$;
ALTER TABLE profile_avatar_assets ENABLE ROW LEVEL SECURITY;
