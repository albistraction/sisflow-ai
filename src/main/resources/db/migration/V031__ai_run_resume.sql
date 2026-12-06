-- "Tentar novamente" continues from the failed step instead of starting over.
ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS resume_from_step INT NOT NULL DEFAULT 0;
ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS retry_of_run_id UUID;
-- Shared by every attempt of the same play, so the runner finds the worktree the previous attempt left behind.
ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS workspace_key VARCHAR(64);
-- Claude Code session id reported by the runner, to continue the same conversation on resume.
ALTER TABLE agent_runs ADD COLUMN IF NOT EXISTS agent_session_id VARCHAR(100);
