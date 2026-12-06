-- Team-scale planning, customer support and software delivery.

CREATE TABLE teams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    slug VARCHAR(80) NOT NULL,
    description TEXT,
    color VARCHAR(7) NOT NULL DEFAULT '#2563EB',
    icon VARCHAR(50) NOT NULL DEFAULT 'users',
    default_wip_limit INTEGER,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ,
    UNIQUE(tenant_id, slug),
    CONSTRAINT ck_team_wip CHECK(default_wip_limit IS NULL OR default_wip_limit > 0)
);
CREATE INDEX idx_teams_tenant ON teams(tenant_id, active, name);

CREATE TABLE team_members (
    team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(30) NOT NULL DEFAULT 'MEMBER',
    capacity_hours NUMERIC(6,2),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY(team_id,user_id),
    CONSTRAINT ck_team_member_role CHECK(role IN ('LEAD','MAINTAINER','DEVELOPER','SUPPORT','MEMBER'))
);
CREATE INDEX idx_team_members_user ON team_members(user_id,team_id);

ALTER TABLE projects ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE;
UPDATE projects p SET tenant_id=c.tenant_id FROM systems s JOIN customers c ON c.id=s.customer_id WHERE p.system_id=s.id AND p.tenant_id IS NULL;
ALTER TABLE projects ALTER COLUMN tenant_id SET NOT NULL;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS project_key VARCHAR(12);
WITH numbered AS (
    SELECT id,
           COALESCE(NULLIF(upper(left(regexp_replace(name,'[^a-zA-Z0-9]','','g'),8)),''),'PRJ') AS base_key,
           row_number() OVER (PARTITION BY tenant_id, COALESCE(NULLIF(upper(left(regexp_replace(name,'[^a-zA-Z0-9]','','g'),8)),''),'PRJ') ORDER BY created_at,id) AS seq
    FROM projects WHERE project_key IS NULL
)
UPDATE projects p SET project_key=CASE WHEN n.seq=1 THEN n.base_key ELSE left(n.base_key,6)||'-'||left(md5(n.id::text),5) END FROM numbered n WHERE n.id=p.id;
ALTER TABLE projects ALTER COLUMN project_key SET NOT NULL;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS color VARCHAR(7) NOT NULL DEFAULT '#2563EB';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS icon VARCHAR(50) NOT NULL DEFAULT 'folder-git-2';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS default_team_id UUID REFERENCES teams(id) ON DELETE SET NULL;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS support_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS delivery_enabled BOOLEAN NOT NULL DEFAULT TRUE;
CREATE UNIQUE INDEX uk_projects_tenant_key ON projects(tenant_id,project_key);
CREATE INDEX idx_projects_tenant_status ON projects(tenant_id,status,name);

CREATE TABLE project_teams (
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    role VARCHAR(30) NOT NULL DEFAULT 'CONTRIBUTOR',
    PRIMARY KEY(project_id,team_id),
    CONSTRAINT ck_project_team_role CHECK(role IN ('OWNER','CONTRIBUTOR','SUPPORT','REVIEWER'))
);

ALTER TABLE tickets ADD COLUMN IF NOT EXISTS team_id UUID REFERENCES teams(id) ON DELETE SET NULL;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS work_item_kind VARCHAR(30) NOT NULL DEFAULT 'TASK';
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS card_color VARCHAR(7);
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS card_icon VARCHAR(50);
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS rank NUMERIC(30,12) NOT NULL DEFAULT 1000;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS severity VARCHAR(20);
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS impact VARCHAR(20);
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS environment_name VARCHAR(100);
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS reproduction_steps TEXT;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS acceptance_criteria TEXT;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS resolution_summary TEXT;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS first_response_at TIMESTAMPTZ;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS waiting_customer_at TIMESTAMPTZ;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS sla_paused_at TIMESTAMPTZ;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS sla_paused_minutes BIGINT NOT NULL DEFAULT 0;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS escalated_at TIMESTAMPTZ;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS release_id UUID;
ALTER TABLE tickets ADD CONSTRAINT ck_ticket_kind CHECK(work_item_kind IN ('INITIATIVE','EPIC','FEATURE','STORY','TASK','BUG','INCIDENT','REQUEST','CHANGE'));
ALTER TABLE tickets ADD CONSTRAINT ck_ticket_severity CHECK(severity IS NULL OR severity IN ('SEV1','SEV2','SEV3','SEV4'));
ALTER TABLE tickets ADD CONSTRAINT ck_ticket_impact CHECK(impact IS NULL OR impact IN ('EXTENSIVE','SIGNIFICANT','MODERATE','MINOR'));
CREATE INDEX idx_tickets_team_board ON tickets(team_id,status_id,rank) WHERE archived_at IS NULL;
CREATE INDEX idx_tickets_project_team ON tickets(project_id,team_id,updated_at DESC) WHERE archived_at IS NULL;
CREATE INDEX idx_tickets_support_queue ON tickets(team_id,escalated_at,due_date,priority,created_at) WHERE archived_at IS NULL;
CREATE INDEX idx_tickets_parent_kind ON tickets(parent_id,work_item_kind);

ALTER TABLE ticket_statuses ADD COLUMN IF NOT EXISTS team_id UUID REFERENCES teams(id) ON DELETE CASCADE;
ALTER TABLE ticket_statuses ADD COLUMN IF NOT EXISTS icon VARCHAR(50);
ALTER TABLE ticket_statuses ADD COLUMN IF NOT EXISTS card_color VARCHAR(7);
ALTER TABLE ticket_statuses ADD COLUMN IF NOT EXISTS pause_sla BOOLEAN NOT NULL DEFAULT FALSE;
DROP INDEX IF EXISTS uk_sprints_one_active_per_tenant;
ALTER TABLE sprints ADD COLUMN IF NOT EXISTS team_id UUID REFERENCES teams(id) ON DELETE SET NULL;
CREATE INDEX idx_sprints_team_dates ON sprints(tenant_id,team_id,starts_at,ends_at);
CREATE UNIQUE INDEX uk_sprints_one_active_per_team ON sprints(tenant_id,COALESCE(project_id,'00000000-0000-0000-0000-000000000000'::uuid),COALESCE(team_id,'00000000-0000-0000-0000-000000000000'::uuid)) WHERE state='ACTIVE';

ALTER TABLE slas ADD COLUMN IF NOT EXISTS first_response_minutes INTEGER;
UPDATE slas SET first_response_minutes=response_time_hours*60 WHERE first_response_minutes IS NULL;
ALTER TABLE slas ALTER COLUMN first_response_minutes SET NOT NULL;
ALTER TABLE slas ALTER COLUMN first_response_minutes SET DEFAULT 480;
ALTER TABLE slas ADD COLUMN IF NOT EXISTS resolution_minutes INTEGER;
UPDATE slas SET resolution_minutes=resolution_time_hours*60 WHERE resolution_minutes IS NULL;
ALTER TABLE slas ALTER COLUMN resolution_minutes SET NOT NULL;
ALTER TABLE slas ALTER COLUMN resolution_minutes SET DEFAULT 4320;
ALTER TABLE slas ADD COLUMN IF NOT EXISTS business_hours_only BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE slas ADD COLUMN IF NOT EXISTS auto_escalate_percent INTEGER NOT NULL DEFAULT 80;
ALTER TABLE slas ADD COLUMN IF NOT EXISTS priority_rules TEXT NOT NULL DEFAULT '{}';
ALTER TABLE slas ADD CONSTRAINT ck_sla_escalate CHECK(auto_escalate_percent BETWEEN 1 AND 100);

ALTER TABLE ticket_interactions ADD COLUMN IF NOT EXISTS channel VARCHAR(20) NOT NULL DEFAULT 'PORTAL';
ALTER TABLE ticket_interactions ADD COLUMN IF NOT EXISTS is_internal BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE ticket_interactions SET is_internal=TRUE WHERE upper(coalesce(interaction_type,'')) IN ('INTERNAL','NOTE');
ALTER TABLE ticket_interactions ADD COLUMN IF NOT EXISTS author_type VARCHAR(20) NOT NULL DEFAULT 'AGENT';
ALTER TABLE ticket_interactions ADD COLUMN IF NOT EXISTS delivery_status VARCHAR(20) NOT NULL DEFAULT 'DELIVERED';
ALTER TABLE ticket_interactions ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
ALTER TABLE ticket_interactions ADD COLUMN IF NOT EXISTS reply_to_id UUID REFERENCES ticket_interactions(id) ON DELETE SET NULL;
ALTER TABLE ticket_interactions ADD COLUMN IF NOT EXISTS metadata TEXT NOT NULL DEFAULT '{}';
ALTER TABLE ticket_interactions ADD CONSTRAINT ck_interaction_channel CHECK(channel IN ('PORTAL','EMAIL','CHAT','PHONE','SYSTEM'));
ALTER TABLE ticket_interactions ADD CONSTRAINT ck_interaction_author CHECK(author_type IN ('CUSTOMER','AGENT','BOT','SYSTEM'));
CREATE INDEX idx_interactions_ticket_feed ON ticket_interactions(ticket_id,created_at,id);

-- Normalize legacy columns whose JPA model evolved before Flyway caught up.
ALTER TABLE project_members ADD COLUMN IF NOT EXISTS role_in_project VARCHAR(50) NOT NULL DEFAULT 'member';
UPDATE project_members SET role_in_project=lower(role) WHERE role IS NOT NULL;
ALTER TABLE customer_accesses ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE customer_accesses ADD COLUMN IF NOT EXISTS label VARCHAR(255);
ALTER TABLE customer_accesses ADD COLUMN IF NOT EXISTS type VARCHAR(50);
ALTER TABLE customer_accesses ADD COLUMN IF NOT EXISTS value TEXT;
ALTER TABLE customer_accesses ADD COLUMN IF NOT EXISTS username VARCHAR(255);
ALTER TABLE customer_accesses ADD COLUMN IF NOT EXISTS password TEXT;
ALTER TABLE customer_accesses ADD COLUMN IF NOT EXISTS notes TEXT;

CREATE TABLE query_definitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    description TEXT,
    query_text TEXT NOT NULL,
    columns_json TEXT NOT NULL DEFAULT '["code","title","status","assignee","updatedAt"]',
    shared BOOLEAN NOT NULL DEFAULT FALSE,
    pinned BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ,
    UNIQUE(owner_id,name)
);
CREATE INDEX idx_queries_available ON query_definitions(tenant_id,team_id,project_id,shared,owner_id);

CREATE TABLE delivery_environments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE, name VARCHAR(100) NOT NULL,
    environment_key VARCHAR(80) NOT NULL, tier VARCHAR(20) NOT NULL DEFAULT 'DEVELOPMENT', color VARCHAR(7) NOT NULL DEFAULT '#64748B',
    url VARCHAR(500), requires_approval BOOLEAN NOT NULL DEFAULT FALSE, protected BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(project_id,environment_key),
    CONSTRAINT ck_environment_tier CHECK(tier IN ('DEVELOPMENT','TEST','STAGING','PRODUCTION'))
);

CREATE TABLE pipelines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE, scm_integration_id UUID REFERENCES scm_integrations(id) ON DELETE SET NULL,
    name VARCHAR(150) NOT NULL, provider VARCHAR(20) NOT NULL, external_id VARCHAR(255), default_branch VARCHAR(255) NOT NULL DEFAULT 'main',
    path VARCHAR(500), enabled BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ,
    UNIQUE(project_id,provider,external_id), CONSTRAINT ck_pipeline_provider CHECK(provider IN ('GITHUB','GITLAB','AZURE','JENKINS','GENERIC'))
);

CREATE TABLE pipeline_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    pipeline_id UUID NOT NULL REFERENCES pipelines(id) ON DELETE CASCADE, external_id VARCHAR(255), status VARCHAR(25) NOT NULL,
    branch VARCHAR(500), commit_sha VARCHAR(64), commit_message TEXT, actor VARCHAR(255), url VARCHAR(1000),
    queued_at TIMESTAMPTZ, started_at TIMESTAMPTZ, finished_at TIMESTAMPTZ, duration_seconds BIGINT,
    test_total INTEGER, test_failed INTEGER, coverage_percent NUMERIC(5,2), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(pipeline_id,external_id), CONSTRAINT ck_pipeline_status CHECK(status IN ('QUEUED','RUNNING','SUCCEEDED','FAILED','CANCELED','SKIPPED','WAITING_APPROVAL'))
);
CREATE INDEX idx_pipeline_runs_project ON pipeline_runs(pipeline_id,created_at DESC);

CREATE TABLE deployments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE, environment_id UUID NOT NULL REFERENCES delivery_environments(id) ON DELETE CASCADE,
    pipeline_run_id UUID REFERENCES pipeline_runs(id) ON DELETE SET NULL, status VARCHAR(25) NOT NULL DEFAULT 'PENDING', version VARCHAR(100),
    commit_sha VARCHAR(64), url VARCHAR(1000), requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL, requested_at TIMESTAMPTZ NOT NULL DEFAULT now(), approved_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ, finished_at TIMESTAMPTZ, rollback_of UUID REFERENCES deployments(id) ON DELETE SET NULL, notes TEXT,
    CONSTRAINT ck_deployment_status CHECK(status IN ('PENDING','WAITING_APPROVAL','IN_PROGRESS','SUCCEEDED','FAILED','CANCELED','ROLLED_BACK'))
);
CREATE INDEX idx_deployments_environment ON deployments(environment_id,requested_at DESC);

CREATE TABLE deployment_work_items (
    deployment_id UUID NOT NULL REFERENCES deployments(id) ON DELETE CASCADE,
    ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    PRIMARY KEY(deployment_id,ticket_id)
);
ALTER TABLE tickets ADD CONSTRAINT fk_ticket_release FOREIGN KEY(release_id) REFERENCES deployments(id) ON DELETE SET NULL;

CREATE TABLE deployment_approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), deployment_id UUID NOT NULL REFERENCES deployments(id) ON DELETE CASCADE,
    reviewer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    comment TEXT, decided_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(deployment_id,reviewer_id),
    CONSTRAINT ck_deployment_approval CHECK(status IN ('PENDING','APPROVED','REJECTED'))
);

-- First team for existing tenants, then attach existing work to it.
INSERT INTO teams(tenant_id,name,slug,description,color,icon)
SELECT id,'Core team','core','Default delivery and support team','#2563EB','users' FROM tenants
ON CONFLICT(tenant_id,slug) DO NOTHING;
UPDATE projects p SET default_team_id=t.id FROM teams t WHERE t.tenant_id=p.tenant_id AND t.slug='core' AND p.default_team_id IS NULL;
INSERT INTO project_teams(project_id,team_id,role) SELECT p.id,p.default_team_id,'OWNER' FROM projects p WHERE p.default_team_id IS NOT NULL ON CONFLICT DO NOTHING;
UPDATE tickets ti SET team_id=p.default_team_id FROM projects p WHERE ti.project_id=p.id AND ti.team_id IS NULL;
UPDATE tickets ti SET team_id=t.id FROM customers c JOIN teams t ON t.tenant_id=c.tenant_id AND t.slug='core' WHERE ti.customer_id=c.id AND ti.team_id IS NULL;
