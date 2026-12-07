package io.snortexware.sisflow.ai;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class RunnerGitAccountServiceTest {
    private final AgentRunnerRepository runners = mock(AgentRunnerRepository.class);
    private final GitAccountRepository accountRepository = mock(GitAccountRepository.class);
    private final GitAccountService accounts = mock(GitAccountService.class);
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);

    private final UUID tenant = UUID.randomUUID();
    private final UUID owner = UUID.randomUUID();
    private final UUID runnerId = UUID.randomUUID();
    private final UUID tokenId = UUID.randomUUID();
    private Map<String, UUID> stored = Map.of();

    /** The mapping table is read through JDBC; the test serves it from a map. */
    private final RunnerGitAccountService service = new RunnerGitAccountService(runners, accountRepository, accounts, jdbc) {
        @Override public Map<String, UUID> chosen(UUID id) { return id.equals(runnerId) ? stored : Map.of(); }
    };

    private GitAccount account(UUID user, String host, String name) {
        return GitAccount.builder().id(UUID.randomUUID()).tenantId(tenant).userId(user).host(host).name(name).build();
    }

    private AgentRunner runner(UUID user) {
        return AgentRunner.builder().id(runnerId).tenantId(tenant).tokenId(tokenId).userId(user).name("nb024349").build();
    }

    private AgentToken token(UUID user) {
        AgentToken t = mock(AgentToken.class);
        when(t.getId()).thenReturn(tokenId);
        when(t.getUserId()).thenReturn(user);
        return t;
    }

    /** Regression: only the machine's owner chooses its accounts, and only among their own. */
    @Test void onlyTheOwnerChoosesAndOnlyTheirOwnAccounts() {
        when(runners.findByIdAndTenantId(runnerId, tenant)).thenReturn(Optional.of(runner(owner)));
        UUID stranger = UUID.randomUUID();
        assertEquals(HttpStatus.FORBIDDEN, assertThrows(AiException.class, () -> service.set(tenant, stranger, runnerId, List.of())).getStatus());

        UUID foreign = UUID.randomUUID();
        when(accounts.get(tenant, owner, foreign)).thenThrow(AiException.notFound("GIT_ACCOUNT"));
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(AiException.class, () -> service.set(tenant, owner, runnerId, List.of(foreign))).getStatus());

        when(runners.findByIdAndTenantId(runnerId, UUID.randomUUID())).thenReturn(Optional.empty());
        verify(jdbc, never()).update(anyString(), any(Object[].class));
    }

    @Test void oneAccountPerHostIsStored() {
        when(runners.findByIdAndTenantId(runnerId, tenant)).thenReturn(Optional.of(runner(owner)));
        GitAccount work = account(owner, "github.com", "Trabalho");
        GitAccount personal = account(owner, "github.com", "Pessoal");
        GitAccount ghe = account(owner, "ghe.example.com", "GHE");
        for (GitAccount a : List.of(work, personal, ghe)) when(accounts.get(tenant, owner, a.getId())).thenReturn(a);
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(AiException.class,
                () -> service.set(tenant, owner, runnerId, List.of(work.getId(), personal.getId()))).getStatus());
        assertEquals(Map.of("github.com", work.getId(), "ghe.example.com", ghe.getId()), service.set(tenant, owner, runnerId, List.of(work.getId(), ghe.getId())));
    }

    @Test void theMachineUsesItsChosenAccountElseTheOwnersDefault() {
        AgentToken token = token(owner);
        AgentRun run = AgentRun.builder().id(UUID.randomUUID()).tenantId(tenant).runnerHost("nb024349").itemKey("AB#1").title("T").build();
        GitAccount work = account(owner, "github.com", "Trabalho");
        GitAccount personal = account(owner, "github.com", "Pessoal");
        when(runners.findByTokenIdAndName(tokenId, "nb024349")).thenReturn(Optional.of(runner(owner)));
        when(accounts.forHost(tenant, owner, "github.com")).thenReturn(Optional.of(personal));
        when(accountRepository.findByIdAndTenantId(work.getId(), tenant)).thenReturn(Optional.of(work));

        assertSame(personal, service.forRun(run, token, "github.com").orElseThrow(), "no choice: the default");
        assertTrue(service.chosenForRun(run, token, "github.com").isEmpty());

        stored = Map.of("github.com", work.getId());
        assertSame(work, service.forRun(run, token, "GitHub.com").orElseThrow());

        // Regression: a choice pointing to another person's account never reaches the runner.
        GitAccount someoneElses = account(UUID.randomUUID(), "github.com", "Outro");
        when(accountRepository.findByIdAndTenantId(someoneElses.getId(), tenant)).thenReturn(Optional.of(someoneElses));
        stored = Map.of("github.com", someoneElses.getId());
        assertSame(personal, service.forRun(run, token, "github.com").orElseThrow());
        assertTrue(service.chosenForRun(run, token, "github.com").isEmpty());
    }
}
