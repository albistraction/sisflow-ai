-- Whether a workflow works on a branch of the repository (worktree) or only in a scratch folder (test-only workflows).
ALTER TABLE agent_workflows ADD COLUMN IF NOT EXISTS use_worktree BOOLEAN NOT NULL DEFAULT TRUE;
