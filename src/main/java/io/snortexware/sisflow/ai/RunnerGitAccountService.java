package io.snortexware.sisflow.ai;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * Which Git account each machine uses, per host. A person may keep several accounts on the same host (say a personal and
 * a work token on github.com) and pick one per runner; without a choice the machine uses that person's oldest account
 * for the host. A runner only ever receives a token of its own owner.
 */
@Service
public class RunnerGitAccountService {
    private final AgentRunnerRepository runners;
    private final GitAccountRepository accountRepository;
    private final GitAccountService accounts;
    private final JdbcTemplate jdbc;

    public RunnerGitAccountService(AgentRunnerRepository runners, GitAccountRepository accountRepository, GitAccountService accounts,
                                   JdbcTemplate jdbc) {
        this.runners = runners;
        this.accountRepository = accountRepository;
        this.accounts = accounts;
        this.jdbc = jdbc;
    }

    /** host → account id chosen for a runner. The runner id must come from a tenant-scoped lookup. */
    public Map<String, UUID> chosen(UUID runnerId) {
        Map<String, UUID> out = new LinkedHashMap<>();
        jdbc.query("SELECT host, git_account_id FROM agent_runner_git_accounts WHERE runner_id = ? ORDER BY host",
                rs -> { out.put(rs.getString(1), rs.getObject(2, UUID.class)); }, runnerId);
        return out;
    }

    /** Replaces the choices of one of the caller's own machines. Only the owner may do it: the accounts hold personal tokens. */
    @Transactional
    public Map<String, UUID> set(UUID tenantId, UUID userId, UUID runnerId, List<UUID> accountIds) {
        AgentRunner runner = runners.findByIdAndTenantId(runnerId, tenantId).orElseThrow(() -> AiException.notFound("RUNNER"));
        if (!runner.getUserId().equals(userId)) throw AiException.forbidden();
        Map<String, UUID> byHost = new LinkedHashMap<>();
        for (UUID id : accountIds == null ? List.<UUID>of() : accountIds) {
            GitAccount a = accounts.get(tenantId, userId, id); // the caller's own account, or not found
            if (byHost.put(a.getHost(), a.getId()) != null) throw AiException.badRequest("RUNNER_GIT_ACCOUNT_HOST_DUPLICATED");
        }
        jdbc.update("DELETE FROM agent_runner_git_accounts WHERE runner_id = ?", runner.getId());
        byHost.forEach((host, id) -> jdbc.update("INSERT INTO agent_runner_git_accounts (runner_id, host, git_account_id) VALUES (?, ?, ?)",
                runner.getId(), host, id));
        return byHost;
    }

    /**
     * The account the machine working on a run uses for a host: the one chosen for that runner, else the token owner's
     * default for the host. A choice that points to someone else's account is ignored.
     */
    public Optional<GitAccount> forRun(AgentRun run, AgentToken token, String host) {
        if (token == null || host == null) return Optional.empty();
        Optional<GitAccount> picked = chosenForRun(run, token, host);
        return picked.isPresent() ? picked : accounts.forHost(run.getTenantId(), token.getUserId(), host);
    }

    /** Only an explicit choice for the machine working on the run. */
    public Optional<GitAccount> chosenForRun(AgentRun run, AgentToken token, String host) {
        if (token == null || host == null || run.getRunnerHost() == null) return Optional.empty();
        String h = host.toLowerCase(Locale.ROOT);
        return runners.findByTokenIdAndName(token.getId(), run.getRunnerHost())
                .map(r -> chosen(r.getId()).get(h))
                .flatMap(id -> accountRepository.findByIdAndTenantId(id, run.getTenantId()))
                .filter(a -> a.getUserId().equals(token.getUserId()) && a.getHost().equals(h));
    }
}
