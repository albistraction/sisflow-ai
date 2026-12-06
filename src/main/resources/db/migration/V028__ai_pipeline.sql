-- AI delivery pipeline: agent tokens, Azure DevOps connections, configurable workflows and agent runs.

CREATE TABLE agent_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    token_prefix VARCHAR(16) NOT NULL,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    tenant_wide BOOLEAN NOT NULL DEFAULT FALSE,
    last_used_at TIMESTAMPTZ,
    last_used_host VARCHAR(255),
    expires_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_agent_tokens_tenant_user ON agent_tokens(tenant_id, user_id);

CREATE TABLE ado_connections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    organization_url VARCHAR(500) NOT NULL,
    project_name VARCHAR(255) NOT NULL,
    pat_encrypted TEXT NOT NULL,
    default_repository VARCHAR(255),
    default_target_branch VARCHAR(255) NOT NULL DEFAULT 'main',
    active_state VARCHAR(80) NOT NULL DEFAULT 'Active',
    review_state VARCHAR(80),
    done_state VARCHAR(80),
    default_query TEXT,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    last_error VARCHAR(500),
    last_checked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, name)
);

CREATE TABLE agent_workflows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    description VARCHAR(1000),
    steps TEXT NOT NULL,
    system_prompt TEXT,
    mcp_servers TEXT,
    allowed_tools VARCHAR(2000),
    model VARCHAR(80),
    permission_mode VARCHAR(40) NOT NULL DEFAULT 'acceptEdits',
    branch_pattern VARCHAR(255) NOT NULL DEFAULT 'ai/{key}-{slug}',
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, name)
);

CREATE TABLE agent_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    workflow_id UUID REFERENCES agent_workflows(id) ON DELETE SET NULL,
    workflow_name VARCHAR(120) NOT NULL,
    workflow_snapshot TEXT NOT NULL,
    source VARCHAR(20) NOT NULL,
    ticket_id UUID REFERENCES tickets(id) ON DELETE SET NULL,
    ado_connection_id UUID REFERENCES ado_connections(id) ON DELETE SET NULL,
    ado_work_item_id BIGINT,
    item_key VARCHAR(60) NOT NULL,
    title VARCHAR(500) NOT NULL,
    task_context TEXT NOT NULL,
    extra_instructions TEXT,
    repository VARCHAR(255),
    base_branch VARCHAR(255),
    branch_name VARCHAR(255),
    status VARCHAR(30) NOT NULL DEFAULT 'QUEUED',
    current_step INT NOT NULL DEFAULT 0,
    started_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    claimed_by_token_id UUID REFERENCES agent_tokens(id) ON DELETE SET NULL,
    runner_host VARCHAR(255),
    claimed_at TIMESTAMPTZ,
    heartbeat_at TIMESTAMPTZ,
    approval_requested_at TIMESTAMPTZ,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    pull_request_url VARCHAR(1000),
    result_summary TEXT,
    error_message VARCHAR(2000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ
);
CREATE INDEX idx_agent_runs_queue ON agent_runs(tenant_id, status, created_at);
CREATE INDEX idx_agent_runs_ticket ON agent_runs(ticket_id);
CREATE INDEX idx_agent_runs_ado ON agent_runs(ado_connection_id, ado_work_item_id);

CREATE TABLE agent_run_events (
    id BIGSERIAL PRIMARY KEY,
    run_id UUID NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
    step_index INT,
    level VARCHAR(10) NOT NULL DEFAULT 'INFO',
    kind VARCHAR(30) NOT NULL DEFAULT 'LOG',
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_agent_run_events_run ON agent_run_events(run_id, id);
