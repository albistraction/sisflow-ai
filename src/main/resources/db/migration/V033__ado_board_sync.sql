-- Two-way sync between Azure DevOps work items and SisFlow work items (board).
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS external_source VARCHAR(20);
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS external_id VARCHAR(100);
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS external_url VARCHAR(1000);
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS external_connection_id UUID REFERENCES ado_connections(id) ON DELETE SET NULL;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS external_state VARCHAR(100);
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS external_synced_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS ux_tickets_external ON tickets(external_connection_id, external_id) WHERE external_connection_id IS NOT NULL;

ALTER TABLE ado_connections ADD COLUMN IF NOT EXISTS sync_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE ado_connections ADD COLUMN IF NOT EXISTS sync_query TEXT;
ALTER TABLE ado_connections ADD COLUMN IF NOT EXISTS sync_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE ado_connections ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ;
ALTER TABLE ado_connections ADD COLUMN IF NOT EXISTS sync_error VARCHAR(1000);
ALTER TABLE ado_connections ADD COLUMN IF NOT EXISTS sync_stats VARCHAR(255);
