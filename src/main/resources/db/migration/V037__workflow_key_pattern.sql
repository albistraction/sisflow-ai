-- How a workflow names the card in branches, commits and pull requests, e.g. "AB#{id}" or "{project}-{code}".
-- Empty keeps the automatic key: AB#<work item> for cards that come from Azure DevOps, SF-<code> otherwise.
ALTER TABLE agent_workflows ADD COLUMN IF NOT EXISTS key_pattern VARCHAR(40);
