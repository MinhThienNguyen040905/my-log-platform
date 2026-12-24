-- The admin sees the history of admin actions on one account (spec 14-admin UC-24).
INSERT INTO role_permissions (role_id, permission_id, created_at)
SELECT r.id, p.id, CURRENT_TIMESTAMP FROM roles r CROSS JOIN permissions p
WHERE r.code = 'SYSTEM_ADMIN' AND p.code = 'audit:read'
ON CONFLICT DO NOTHING;
