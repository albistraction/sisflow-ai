-- The Azure DevOps team board mirrored by a connection, and its definition as read from ADO (columns, lanes, card rules).
ALTER TABLE ado_connections ADD COLUMN IF NOT EXISTS board_team VARCHAR(255);
ALTER TABLE ado_connections ADD COLUMN IF NOT EXISTS board_name VARCHAR(255);
ALTER TABLE ado_connections ADD COLUMN IF NOT EXISTS board_config TEXT;
ALTER TABLE ado_connections ADD COLUMN IF NOT EXISTS board_config_at TIMESTAMPTZ;
