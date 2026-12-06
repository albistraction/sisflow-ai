-- Aligns tables whose V001 definition drifted from the JPA entities (found by diffing every entity against the live schema).
-- Additive only: new columns are added and NOT NULL is relaxed on legacy columns the entities no longer write.

-- audit_events: AuditEvent writes ticket_id/actor_id/action/old_value/new_value. Inserting a work item failed with
-- "column actor_id does not exist".
ALTER TABLE audit_events ADD COLUMN IF NOT EXISTS actor_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE audit_events ADD COLUMN IF NOT EXISTS old_value TEXT;
ALTER TABLE audit_events ADD COLUMN IF NOT EXISTS new_value TEXT;
ALTER TABLE audit_events ALTER COLUMN entity_type DROP NOT NULL;
ALTER TABLE audit_events ALTER COLUMN entity_id DROP NOT NULL;
ALTER TABLE audit_events ALTER COLUMN id SET DEFAULT gen_random_uuid();
CREATE INDEX IF NOT EXISTS idx_audit_events_actor ON audit_events(actor_id);

-- attachments: Attachment maps file_path, ticket_id and interaction_id.
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS file_path VARCHAR(1000);
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS ticket_id UUID REFERENCES tickets(id) ON DELETE CASCADE;
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS interaction_id UUID REFERENCES ticket_interactions(id) ON DELETE CASCADE;
ALTER TABLE attachments ALTER COLUMN file_url DROP NOT NULL;
CREATE INDEX IF NOT EXISTS idx_attachments_ticket ON attachments(ticket_id);

-- ticket_attachments: TicketAttachment stores file metadata inline instead of referencing attachments.
ALTER TABLE ticket_attachments ADD COLUMN IF NOT EXISTS uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE ticket_attachments ADD COLUMN IF NOT EXISTS file_name VARCHAR(255);
ALTER TABLE ticket_attachments ADD COLUMN IF NOT EXISTS file_url TEXT;
ALTER TABLE ticket_attachments ADD COLUMN IF NOT EXISTS file_size BIGINT;
ALTER TABLE ticket_attachments ADD COLUMN IF NOT EXISTS mime_type VARCHAR(255);
ALTER TABLE ticket_attachments ALTER COLUMN attachment_id DROP NOT NULL;

-- categories: Category.type (ticket | knowledge).
ALTER TABLE categories ADD COLUMN IF NOT EXISTS type VARCHAR(30) NOT NULL DEFAULT 'ticket';

-- ticket_homologations: TicketHomologation.comment (the legacy column was "notes").
ALTER TABLE ticket_homologations ADD COLUMN IF NOT EXISTS comment TEXT;
UPDATE ticket_homologations SET comment = notes WHERE comment IS NULL AND notes IS NOT NULL;
