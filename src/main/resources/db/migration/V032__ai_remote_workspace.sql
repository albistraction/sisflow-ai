-- Remote workspace: browse/diff/edit a run's worktree from the app, runner registry (RustDesk) and follow-ups.

-- Commands addressed to the runner that holds a run's worktree (not to "any runner logged in to a Git host").
ALTER TABLE runner_commands ADD COLUMN IF NOT EXISTS target_token_id UUID REFERENCES agent_tokens(id) ON DELETE CASCADE;
ALTER TABLE runner_commands ADD COLUMN IF NOT EXISTS target_runner VARCHAR(255);
ALTER TABLE runner_commands ADD COLUMN IF NOT EXISTS run_id UUID REFERENCES agent_runs(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_runner_commands_target ON runner_commands(target_token_id, status, created_at);

-- Machines running sisflow-agent (one row per token + runner name), with their RustDesk ID.
CREATE TABLE IF NOT EXISTS agent_runners (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    token_id UUID NOT NULL REFERENCES agent_tokens(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    hostname VARCHAR(255),
    os VARCHAR(100),
    version VARCHAR(50),
    rustdesk_id VARCHAR(50),
    gh_hosts VARCHAR(2000),
    last_seen_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_agent_runners_token_name UNIQUE (token_id, name)
);
CREATE INDEX IF NOT EXISTS idx_agent_runners_tenant ON agent_runners(tenant_id, last_seen_at);

-- Private RustDesk server of the tenant (ID/relay server, public key, web client).
CREATE TABLE IF NOT EXISTS remote_access_settings (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    rustdesk_id_server VARCHAR(255),
    rustdesk_relay_server VARCHAR(255),
    rustdesk_api_server VARCHAR(255),
    rustdesk_public_key VARCHAR(255),
    rustdesk_web_client_url VARCHAR(500),
    rustdesk_link_template VARCHAR(500),
    rustdesk_config_string VARCHAR(2000),
    updated_at TIMESTAMPTZ
);

-- Last diff the runner reported (kept after the worktree is gone) and follow-up runs on the same worktree.
ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS diff_snapshot TEXT;
ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS diff_updated_at TIMESTAMPTZ;
ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS continue_workspace BOOLEAN NOT NULL DEFAULT FALSE;
