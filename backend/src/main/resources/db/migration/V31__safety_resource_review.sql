-- Support resources are drafted, approved and replaced by an admin (spec 14-admin UC-28).
ALTER TABLE safety_resources
    ADD COLUMN replaces_id UUID REFERENCES safety_resources(id),
    ADD COLUMN created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN approved_by UUID REFERENCES users(id) ON DELETE SET NULL;

-- At most one pending replacement per resource.
CREATE UNIQUE INDEX uq_safety_resources_pending_replacement ON safety_resources(replaces_id) WHERE status = 'DRAFT';
