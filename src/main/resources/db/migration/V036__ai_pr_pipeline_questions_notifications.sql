-- PR pipeline snapshot reported by the runner, questions from the agent answered in the app, and run notifications.

-- Last pipeline status of the run's pull request (fetched on the runner with gh / az).
ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS pr_checks TEXT;
ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS pr_checks_status VARCHAR(20);
ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS pr_checks_updated_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_agent_runs_pr_checks ON agent_runs(tenant_id, created_at DESC) WHERE pr_checks_status IS NOT NULL;

-- A question Claude asks while working; the person who started the run answers it in SisFlow.
CREATE TABLE IF NOT EXISTS agent_run_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    run_id UUID NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
    step_index INT,
    question TEXT NOT NULL,
    answer TEXT,
    asked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    answered_at TIMESTAMPTZ,
    answered_by UUID REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_run_questions_run ON agent_run_questions(run_id, asked_at);

-- Notifications about AI runs open the run, not only a ticket.
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS link_url VARCHAR(500);
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS ck_notification_type;
ALTER TABLE notifications ADD CONSTRAINT ck_notification_type
    CHECK (type IN ('ASSIGNED','MENTIONED','COMMENTED','STATUS_CHANGED','DUE_SOON','SPRINT_CHANGED','INTEGRATION','AI_RUN'));

-- Workflows that open a pull request also follow its pipeline. Row by row, so one malformed workflow cannot stop the migration.
DO $$
DECLARE w RECORD;
BEGIN
    FOR w IN SELECT id, steps FROM agent_workflows WHERE steps LIKE '%"OPEN_PR"%' AND steps NOT LIKE '%"PR_CHECKS"%' LOOP
        BEGIN
            IF jsonb_typeof(w.steps::jsonb) = 'array' AND jsonb_array_length(w.steps::jsonb) < 30 THEN
                UPDATE agent_workflows
                   SET steps = (w.steps::jsonb || '[{"type":"PR_CHECKS","name":"Acompanhar pipeline do PR","timeoutMinutes":30}]'::jsonb)::text,
                       updated_at = now()
                 WHERE id = w.id;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
    END LOOP;
END $$;
