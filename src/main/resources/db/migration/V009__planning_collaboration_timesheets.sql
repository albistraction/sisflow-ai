-- Planning, collaboration, source control and weekly time tracking.
-- Every new aggregate is scoped directly to the real tenant boundary.

ALTER TABLE tickets ADD COLUMN IF NOT EXISTS sprint_id UUID;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES tickets(id) ON DELETE SET NULL;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS story_points INTEGER;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS board_order NUMERIC(20,6) NOT NULL DEFAULT 1000;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS due_date DATE;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS estimate_minutes INTEGER;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS health VARCHAR(20) NOT NULL DEFAULT 'ON_TRACK';
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS source_branch VARCHAR(500);
ALTER TABLE tickets ADD CONSTRAINT ck_tickets_story_points CHECK (story_points IS NULL OR story_points >= 0);
ALTER TABLE tickets ADD CONSTRAINT ck_tickets_estimate CHECK (estimate_minutes IS NULL OR estimate_minutes >= 0);
ALTER TABLE tickets ADD CONSTRAINT ck_tickets_health CHECK (health IN ('ON_TRACK','AT_RISK','OFF_TRACK'));
ALTER TABLE tickets ADD CONSTRAINT ck_tickets_plan_dates CHECK (due_date IS NULL OR start_date IS NULL OR due_date >= start_date);

ALTER TABLE ticket_statuses ADD COLUMN IF NOT EXISTS wip_limit INTEGER;
ALTER TABLE ticket_statuses ADD COLUMN IF NOT EXISTS category VARCHAR(20) NOT NULL DEFAULT 'STARTED';
ALTER TABLE ticket_statuses ADD CONSTRAINT ck_ticket_status_wip CHECK (wip_limit IS NULL OR wip_limit > 0);
ALTER TABLE ticket_statuses ADD CONSTRAINT ck_ticket_status_category CHECK (category IN ('BACKLOG','UNSTARTED','STARTED','COMPLETED','CANCELED'));
UPDATE ticket_statuses SET category = CASE
    WHEN is_closed THEN 'COMPLETED'
    WHEN lower(name) LIKE '%backlog%' THEN 'BACKLOG'
    WHEN lower(name) IN ('ready','to do','todo','a fazer') THEN 'UNSTARTED'
    ELSE 'STARTED' END;

CREATE TABLE sprints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
    name VARCHAR(120) NOT NULL,
    goal TEXT,
    state VARCHAR(20) NOT NULL DEFAULT 'PLANNED',
    starts_at DATE,
    ends_at DATE,
    committed_points INTEGER,
    completed_points INTEGER,
    committed_items INTEGER,
    completed_items INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ,
    CONSTRAINT ck_sprint_state CHECK (state IN ('PLANNED','ACTIVE','COMPLETED')),
    CONSTRAINT ck_sprint_dates CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at >= starts_at)
);
CREATE UNIQUE INDEX uk_sprints_one_active_per_tenant ON sprints(tenant_id) WHERE state = 'ACTIVE';
CREATE INDEX idx_sprints_tenant_state ON sprints(tenant_id, state, starts_at);
ALTER TABLE tickets ADD CONSTRAINT fk_tickets_sprint FOREIGN KEY (sprint_id) REFERENCES sprints(id) ON DELETE SET NULL;

CREATE TABLE labels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    color VARCHAR(7) NOT NULL DEFAULT '#64748B',
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uk_labels_tenant_name UNIQUE (tenant_id, name)
);
CREATE TABLE ticket_labels (
    ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    label_id UUID NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY(ticket_id, label_id)
);

CREATE TABLE work_item_relations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    source_ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    target_ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    relation_type VARCHAR(20) NOT NULL,
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_work_item_relation_type CHECK (relation_type IN ('BLOCKS','RELATES_TO','DUPLICATES')),
    CONSTRAINT ck_work_item_relation_distinct CHECK (source_ticket_id <> target_ticket_id),
    CONSTRAINT uk_work_item_relation UNIQUE(source_ticket_id,target_ticket_id,relation_type)
);
CREATE INDEX idx_work_item_relations_source ON work_item_relations(tenant_id,source_ticket_id);
CREATE INDEX idx_work_item_relations_target ON work_item_relations(tenant_id,target_ticket_id);

CREATE TABLE work_item_subscribers (
    ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY(ticket_id,user_id)
);

CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    ticket_id UUID REFERENCES tickets(id) ON DELETE CASCADE,
    type VARCHAR(30) NOT NULL,
    title VARCHAR(255) NOT NULL,
    body TEXT,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_notification_type CHECK (type IN ('ASSIGNED','MENTIONED','COMMENTED','STATUS_CHANGED','DUE_SOON','SPRINT_CHANGED','INTEGRATION'))
);
CREATE INDEX idx_notifications_user ON notifications(tenant_id,user_id,created_at DESC);

CREATE TABLE saved_views (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    view_type VARCHAR(20) NOT NULL DEFAULT 'LIST',
    filters_json TEXT NOT NULL DEFAULT '{}',
    shared BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ,
    CONSTRAINT ck_saved_view_type CHECK (view_type IN ('LIST','BOARD','ROADMAP')),
    CONSTRAINT uk_saved_view_owner_name UNIQUE(owner_id,name)
);

CREATE TABLE scm_integrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
    provider VARCHAR(20) NOT NULL,
    base_url VARCHAR(500),
    repository_owner VARCHAR(255) NOT NULL,
    repository_name VARCHAR(255) NOT NULL,
    access_token_encrypted TEXT,
    webhook_secret VARCHAR(255) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ,
    CONSTRAINT ck_scm_provider CHECK (provider IN ('GITHUB','GITLAB')),
    CONSTRAINT uk_scm_tenant_repo UNIQUE(tenant_id,provider,repository_owner,repository_name)
);

ALTER TABLE time_entries ADD COLUMN IF NOT EXISTS work_date DATE;
UPDATE time_entries SET work_date = created_at::date WHERE work_date IS NULL;
ALTER TABLE time_entries ALTER COLUMN work_date SET NOT NULL;
ALTER TABLE time_entries ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

CREATE INDEX idx_tickets_board ON tickets(status_id,board_order) WHERE archived_at IS NULL;
CREATE INDEX idx_tickets_parent ON tickets(parent_id);
CREATE INDEX idx_tickets_sprint ON tickets(sprint_id);
CREATE INDEX idx_tickets_due ON tickets(due_date) WHERE archived_at IS NULL;
CREATE INDEX idx_time_entries_user_week ON time_entries(user_id,work_date);
CREATE INDEX idx_ticket_search ON tickets USING GIN (to_tsvector('simple',coalesce(title,'') || ' ' || coalesce(description,'')));
