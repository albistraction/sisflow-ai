-- Whether the agent gets the SisFlow MCP server in a workflow (progress log, comments, questions, looking up other cards).
ALTER TABLE agent_workflows ADD COLUMN IF NOT EXISTS sisflow_mcp BOOLEAN NOT NULL DEFAULT TRUE;
