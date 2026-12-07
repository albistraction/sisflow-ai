-- Azure DevOps details kept on synced items: assignee as named in ADO, item type, every field and the links.
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS external_type VARCHAR(100);
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS external_assignee_name VARCHAR(255);
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS external_assignee_email VARCHAR(255);
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS external_fields TEXT;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS external_relations TEXT;
