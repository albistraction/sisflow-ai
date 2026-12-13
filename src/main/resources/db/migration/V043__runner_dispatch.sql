-- Which machine runs what: a run limit per machine, each user's machines in order of preference (the first is
-- the default), and the machine a run was sent to (with or without fallback to the user's next machines).
ALTER TABLE agent_runners ADD COLUMN IF NOT EXISTS max_runs INT NOT NULL DEFAULT 1;
ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS target_runner_id UUID REFERENCES agent_runners(id) ON DELETE SET NULL;
ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS allow_fallback BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS runner_preferences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    runner_id UUID NOT NULL REFERENCES agent_runners(id) ON DELETE CASCADE,
    position INT NOT NULL,
    CONSTRAINT uq_runner_preferences UNIQUE (user_id, runner_id)
);
CREATE INDEX IF NOT EXISTS ix_runner_preferences_user ON runner_preferences (tenant_id, user_id, position);
