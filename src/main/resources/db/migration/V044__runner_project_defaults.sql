-- Each person's default machine per project ("projects of customer X go to the company machine"): it comes before
-- their general order when they press Play without choosing a machine.
CREATE TABLE IF NOT EXISTS runner_project_defaults (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    runner_id UUID NOT NULL REFERENCES agent_runners(id) ON DELETE CASCADE,
    CONSTRAINT uq_runner_project_defaults UNIQUE (user_id, project_id)
);
CREATE INDEX IF NOT EXISTS ix_runner_project_defaults_user ON runner_project_defaults (tenant_id, user_id);
