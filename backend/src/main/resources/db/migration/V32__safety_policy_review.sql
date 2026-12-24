-- The admin drafts, approves and retires safety policies (spec 14-admin UC-28).
ALTER TABLE safety_policy_versions
    ADD COLUMN created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN evaluation_ref VARCHAR(500),
    ADD COLUMN retired_at TIMESTAMPTZ;

-- One approved policy at a time. Fails if the database already holds more: which one counts is the admin's decision.
CREATE UNIQUE INDEX uq_safety_policy_versions_approved ON safety_policy_versions ((true)) WHERE status = 'APPROVED';
