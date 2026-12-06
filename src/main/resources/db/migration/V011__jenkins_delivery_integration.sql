CREATE TABLE jenkins_connections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    base_url VARCHAR(1000) NOT NULL,
    username VARCHAR(255) NOT NULL,
    api_token_encrypted TEXT NOT NULL,
    webhook_secret_encrypted TEXT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    jenkins_version VARCHAR(80),
    last_error VARCHAR(500),
    last_checked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, name)
);

ALTER TABLE pipelines
    ADD COLUMN jenkins_connection_id UUID REFERENCES jenkins_connections(id) ON DELETE SET NULL;

ALTER TABLE pipeline_runs
    ADD COLUMN queue_id BIGINT;

CREATE TABLE pipeline_run_work_items (
    pipeline_run_id UUID NOT NULL REFERENCES pipeline_runs(id) ON DELETE CASCADE,
    ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    PRIMARY KEY (pipeline_run_id, ticket_id)
);

CREATE INDEX idx_jenkins_connections_project ON jenkins_connections(tenant_id, project_id);
CREATE INDEX idx_pipelines_jenkins_connection ON pipelines(jenkins_connection_id);
CREATE INDEX idx_pipeline_runs_queue ON pipeline_runs(pipeline_id, queue_id) WHERE queue_id IS NOT NULL;
