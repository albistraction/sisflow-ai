-- A person may keep several Git accounts on the same host (e.g. a personal and a work token on github.com)
-- and choose which one each of their machines uses.
ALTER TABLE git_accounts DROP CONSTRAINT IF EXISTS uk_git_accounts_user_host;
ALTER TABLE git_accounts ADD CONSTRAINT uk_git_accounts_user_host_name UNIQUE (tenant_id, user_id, host, name);

CREATE TABLE IF NOT EXISTS agent_runner_git_accounts (
    runner_id UUID NOT NULL REFERENCES agent_runners(id) ON DELETE CASCADE,
    host VARCHAR(255) NOT NULL,
    git_account_id UUID NOT NULL REFERENCES git_accounts(id) ON DELETE CASCADE,
    PRIMARY KEY (runner_id, host)
);
