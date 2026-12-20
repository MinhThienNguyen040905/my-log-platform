-- Account plan Free/Pro granted by an admin (spec 14-admin UC-30). A label only for now: no feature checks it.
-- The effective plan is computed on read: PRO with a past expiry counts as FREE, so no job downgrades it.
-- users already has RLS enabled and Data API grants revoked (V15).
ALTER TABLE users
    ADD COLUMN plan_tier VARCHAR(16) NOT NULL DEFAULT 'FREE' CHECK (plan_tier IN ('FREE', 'PRO')),
    ADD COLUMN plan_expires_at TIMESTAMPTZ,
    ADD CONSTRAINT chk_users_plan_expiry CHECK (plan_tier = 'PRO' OR plan_expires_at IS NULL);

INSERT INTO permissions (id, code, description, created_at) VALUES
 ('01990000-0000-7000-8000-000000000110', 'users:manage-plan', 'Grant or remove the Pro plan of user accounts', CURRENT_TIMESTAMP);
INSERT INTO role_permissions (role_id, permission_id, created_at)
SELECT r.id, p.id, CURRENT_TIMESTAMP FROM roles r CROSS JOIN permissions p
WHERE r.code = 'SYSTEM_ADMIN' AND p.code = 'users:manage-plan'
ON CONFLICT DO NOTHING;
