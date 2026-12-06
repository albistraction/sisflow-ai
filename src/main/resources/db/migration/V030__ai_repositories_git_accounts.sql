-- AI pipeline: decouples cards (SisFlow/ADO), repositories (GitHub, GitHub Enterprise, Azure Repos) and runners.
-- See docs/PLAN_REPOSITORIES.md.

-- Agent tokens are scoped to a customer: a runner only claims runs of that customer's projects (NULL = any).
ALTER TABLE agent_tokens ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES customers(id) ON DELETE CASCADE;

-- Git accounts of a user. executor = who can reach the host's API:
--   SERVER: the SisFlow server, with the encrypted token (github.com, reachable GHE).
--   RUNNER: only the user's runner, with its local `gh` login (GitHub Enterprise behind a VPN). No token stored.
CREATE TABLE IF NOT EXISTS git_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    provider VARCHAR(30) NOT NULL,
    host VARCHAR(255) NOT NULL,
    api_url VARCHAR(500) NOT NULL,
    executor VARCHAR(10) NOT NULL,
    token_encrypted TEXT,
    login VARCHAR(255),
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    last_error VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_git_accounts_provider CHECK (provider IN ('GITHUB','GITHUB_ENTERPRISE')),
    CONSTRAINT ck_git_accounts_executor CHECK (executor IN ('SERVER','RUNNER')),
    CONSTRAINT uk_git_accounts_user_host UNIQUE (tenant_id, user_id, host)
);

-- Repositories: one table for every provider, linked to a project. slug = host/owner/repo (ADO: dev.azure.com/org/project/repo).
ALTER TABLE scm_integrations DROP CONSTRAINT IF EXISTS ck_scm_provider;
ALTER TABLE scm_integrations ADD CONSTRAINT ck_scm_provider CHECK (provider IN ('GITHUB','GITLAB','GITHUB_ENTERPRISE','AZURE_REPOS'));
ALTER TABLE scm_integrations ALTER COLUMN webhook_secret DROP NOT NULL;
ALTER TABLE scm_integrations ADD COLUMN IF NOT EXISTS git_account_id UUID REFERENCES git_accounts(id) ON DELETE SET NULL;
ALTER TABLE scm_integrations ADD COLUMN IF NOT EXISTS ado_connection_id UUID REFERENCES ado_connections(id) ON DELETE SET NULL;
ALTER TABLE scm_integrations ADD COLUMN IF NOT EXISTS host VARCHAR(255);
ALTER TABLE scm_integrations ADD COLUMN IF NOT EXISTS slug VARCHAR(500);
ALTER TABLE scm_integrations ADD COLUMN IF NOT EXISTS clone_url VARCHAR(1000);
ALTER TABLE scm_integrations ADD COLUMN IF NOT EXISTS web_url VARCHAR(1000);
ALTER TABLE scm_integrations ADD COLUMN IF NOT EXISTS default_branch VARCHAR(255) NOT NULL DEFAULT 'main';
ALTER TABLE scm_integrations ADD COLUMN IF NOT EXISTS is_default BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE scm_integrations SET host = COALESCE(NULLIF(regexp_replace(COALESCE(base_url, ''), '^https?://(api\.)?([^/]+).*$', '\2'), ''), 'github.com')
 WHERE host IS NULL;
UPDATE scm_integrations SET slug = lower(host || '/' || repository_owner || '/' || repository_name) WHERE slug IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uk_scm_tenant_slug ON scm_integrations(tenant_id, slug);
CREATE INDEX IF NOT EXISTS idx_scm_project ON scm_integrations(project_id);

-- Backfill: projects that already name a GitHub repository get a repository record.
INSERT INTO scm_integrations (tenant_id, project_id, provider, repository_owner, repository_name, host, slug, clone_url, web_url, is_default, enabled)
SELECT p.tenant_id, p.id, 'GITHUB', p.github_owner, p.github_repository, 'github.com',
       lower('github.com/' || p.github_owner || '/' || p.github_repository),
       'https://github.com/' || p.github_owner || '/' || p.github_repository || '.git',
       'https://github.com/' || p.github_owner || '/' || p.github_repository, TRUE, TRUE
  FROM projects p
 WHERE COALESCE(p.github_owner, '') <> '' AND COALESCE(p.github_repository, '') <> ''
ON CONFLICT DO NOTHING;

-- An ADO connection feeds the cards of one SisFlow project.
ALTER TABLE ado_connections ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES projects(id) ON DELETE SET NULL;

ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS repository_id UUID REFERENCES scm_integrations(id) ON DELETE SET NULL;
ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES customers(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_agent_runs_claim ON agent_runs(tenant_id, status, customer_id, created_at);

ALTER TABLE agent_workflows ADD COLUMN IF NOT EXISTS github_mcp BOOLEAN NOT NULL DEFAULT FALSE;

-- Work that only a runner can do (e.g. list/create repositories on a GitHub Enterprise behind a VPN).
CREATE TABLE IF NOT EXISTS runner_commands (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES customers(id) ON DELETE CASCADE,
    type VARCHAR(30) NOT NULL,
    host VARCHAR(255) NOT NULL,
    payload TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    result TEXT,
    error VARCHAR(2000),
    claimed_by_token_id UUID REFERENCES agent_tokens(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    claimed_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,
    CONSTRAINT ck_runner_commands_status CHECK (status IN ('PENDING','CLAIMED','DONE','FAILED','EXPIRED'))
);
CREATE INDEX IF NOT EXISTS idx_runner_commands_pending ON runner_commands(tenant_id, status, created_at);
