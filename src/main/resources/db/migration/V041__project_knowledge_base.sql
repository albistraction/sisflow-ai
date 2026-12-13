-- Project knowledge base: per-project documentation (Markdown with frontmatter), its history, the canonical
-- database schema uploads and the public-page settings. The project's repository (docs/kb) is the source of
-- truth; these tables are the mirror the app, the search and the public pages read, plus edits made in the
-- app that still have to go back to Git (pending_export).

CREATE TABLE IF NOT EXISTS kb_spaces (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id            UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    project_id           UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    template_id          VARCHAR(120) NOT NULL DEFAULT 'sisflow/padrao@1',
    git_root             VARCHAR(255) NOT NULL DEFAULT 'docs/kb',
    public_enabled       BOOLEAN NOT NULL DEFAULT FALSE,
    public_slug          VARCHAR(80),
    public_business_only BOOLEAN NOT NULL DEFAULT FALSE,
    public_schema        BOOLEAN NOT NULL DEFAULT FALSE,
    public_title         VARCHAR(160),
    last_sync_commit     VARCHAR(64),
    last_sync_at         TIMESTAMPTZ,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_kb_spaces_project UNIQUE (project_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_kb_spaces_public_slug ON kb_spaces (public_slug) WHERE public_slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_kb_spaces_tenant ON kb_spaces (tenant_id);

CREATE TABLE IF NOT EXISTS kb_documents (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id        UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    space_id         UUID NOT NULL REFERENCES kb_spaces(id) ON DELETE CASCADE,
    path             VARCHAR(300) NOT NULL,
    doc_type         VARCHAR(40),
    title            VARCHAR(300) NOT NULL,
    summary          VARCHAR(600),
    content          TEXT NOT NULL,
    visibility       VARCHAR(10) NOT NULL DEFAULT 'private',
    source           VARCHAR(10) NOT NULL DEFAULT 'manual',
    version          INTEGER NOT NULL DEFAULT 1,
    git_hash         VARCHAR(64),
    git_commit       VARCHAR(64),
    pending_export   BOOLEAN NOT NULL DEFAULT FALSE,
    deleted          BOOLEAN NOT NULL DEFAULT FALSE,
    updated_by       UUID,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_kb_documents_path UNIQUE (space_id, path),
    CONSTRAINT ck_kb_documents_visibility CHECK (visibility IN ('private', 'public')),
    CONSTRAINT ck_kb_documents_source CHECK (source IN ('manual', 'git', 'schema', 'ai'))
);
CREATE INDEX IF NOT EXISTS ix_kb_documents_tenant_space ON kb_documents (tenant_id, space_id);

CREATE TABLE IF NOT EXISTS kb_document_versions (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    document_id  UUID NOT NULL REFERENCES kb_documents(id) ON DELETE CASCADE,
    version      INTEGER NOT NULL,
    title        VARCHAR(300) NOT NULL,
    content      TEXT NOT NULL,
    source       VARCHAR(10) NOT NULL,
    author_id    UUID,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_kb_document_versions_doc ON kb_document_versions (document_id, version DESC);

CREATE TABLE IF NOT EXISTS kb_schemas (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    space_id       UUID NOT NULL REFERENCES kb_spaces(id) ON DELETE CASCADE,
    database_name  VARCHAR(120) NOT NULL,
    version        INTEGER NOT NULL,
    adapter        VARCHAR(160) NOT NULL,
    source_commit  VARCHAR(64),
    content        TEXT NOT NULL,
    table_count    INTEGER NOT NULL,
    changes        TEXT,
    uploaded_by    UUID,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_kb_schemas_version UNIQUE (space_id, database_name, version)
);
CREATE INDEX IF NOT EXISTS ix_kb_schemas_tenant_space ON kb_schemas (tenant_id, space_id);
