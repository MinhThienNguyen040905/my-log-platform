-- One admin role, ADMIN, holding every admin permission (spec 14-admin section 3).
-- SYSTEM_ADMIN is renamed, so its holders keep their assignment and expiry. Holders of the narrower
-- roles lose admin access instead of being raised to full access.
UPDATE roles SET code = 'ADMIN', name = 'Administrator', description = 'Every admin permission'
WHERE code = 'SYSTEM_ADMIN';

DELETE FROM user_roles WHERE role_id IN (SELECT id FROM roles
    WHERE code IN ('CONTENT_EDITOR', 'CONTENT_APPROVER', 'SAFETY_ADMIN', 'SUPPORT_AGENT', 'AUDITOR'));
DELETE FROM roles WHERE code IN ('CONTENT_EDITOR', 'CONTENT_APPROVER', 'SAFETY_ADMIN', 'SUPPORT_AGENT', 'AUDITOR');

-- Every permission that exists today is an admin permission.
INSERT INTO role_permissions (role_id, permission_id, created_at)
SELECT r.id, p.id, CURRENT_TIMESTAMP FROM roles r CROSS JOIN permissions p
WHERE r.code = 'ADMIN'
ON CONFLICT DO NOTHING;
