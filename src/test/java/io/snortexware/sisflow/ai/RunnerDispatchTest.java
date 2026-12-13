package io.snortexware.sisflow.ai;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.OffsetDateTime;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Which machine takes a queued run: target first, fallback in the starter's order, limits, shared machines. */
class RunnerDispatchTest {
    private final AgentRunnerRepository runners = mock(AgentRunnerRepository.class);
    private final AgentTokenRepository tokens = mock(AgentTokenRepository.class);
    private final RunnerPreferenceRepository prefs = mock(RunnerPreferenceRepository.class);
    private final AgentRunRepository runs = mock(AgentRunRepository.class);
    private final RunnerProjectDefaultRepository projectDefaults = mock(RunnerProjectDefaultRepository.class);
    private final RunnerDispatchService dispatch = new RunnerDispatchService(runners, tokens, prefs, runs, projectDefaults);
    private final UUID tenant = UUID.randomUUID(), me = UUID.randomUUID(), admin = UUID.randomUUID(), other = UUID.randomUUID();
    private final Map<UUID, Long> busy = new HashMap<>();
    private final List<AgentRunner> all = new ArrayList<>();
    private AgentRunner company, personal, shared;

    private AgentRunner machine(String name, UUID owner, boolean tenantWide, UUID customer, int created) {
        AgentToken t = AgentToken.builder().id(UUID.randomUUID()).tenantId(tenant).userId(owner).tenantWide(tenantWide).customerId(customer).build();
        AgentRunner r = AgentRunner.builder().id(UUID.randomUUID()).tenantId(tenant).tokenId(t.getId()).userId(owner).name(name)
                .lastSeenAt(OffsetDateTime.now()).maxRuns(1).createdAt(OffsetDateTime.now().minusDays(created)).build();
        when(tokens.findById(t.getId())).thenReturn(Optional.of(t));
        when(runners.findById(r.getId())).thenReturn(Optional.of(r));
        when(runners.findByIdAndTenantId(r.getId(), tenant)).thenReturn(Optional.of(r));
        when(runs.countByClaimedByTokenIdAndRunnerHostIgnoreCaseAndStatusIn(eq(t.getId()), eq(name), any())).thenAnswer(i -> busy.getOrDefault(r.getId(), 0L));
        all.add(r);
        return r;
    }

    @BeforeEach void setUp() {
        company = machine("empresa", me, false, null, 3);
        personal = machine("pessoal", me, false, null, 2);
        shared = machine("compartilhada", admin, true, null, 1);
        when(runners.findByTenantIdAndUserIdOrderByCreatedAtAsc(eq(tenant), any())).thenAnswer(i -> all.stream()
                .filter(r -> r.getUserId().equals(i.getArgument(1))).sorted(Comparator.comparing(AgentRunner::getCreatedAt)).toList());
        when(prefs.findByTenantIdAndUserIdOrderByPositionAsc(any(), any())).thenReturn(List.of());
    }

    private AgentRun run(UUID startedBy, AgentRunner target, boolean fallback) {
        return AgentRun.builder().id(UUID.randomUUID()).tenantId(tenant).startedBy(startedBy)
                .targetRunnerId(target == null ? null : target.getId()).allowFallback(fallback).build();
    }

    @Test void theChosenMachineTakesItAndTheOthersWait() {
        AgentRun r = run(me, personal, true);
        assertTrue(dispatch.lookup().shouldTake(r, personal));
        assertFalse(dispatch.lookup().shouldTake(r, company));
    }

    @Test void fullOrOfflineTargetFallsBackInTheStartersOrder() {
        AgentRun r = run(me, company, true);
        busy.put(company.getId(), 1L);
        assertTrue(dispatch.lookup().shouldTake(r, personal));
        assertEquals("Passou para a máquina pessoal porque empresa está ocupada (1/1).", dispatch.lookup().fallbackReason(r, personal));
        busy.clear();
        company.setLastSeenAt(OffsetDateTime.now().minusMinutes(10));
        assertTrue(dispatch.lookup().shouldTake(r, personal));
        assertTrue(dispatch.lookup().fallbackReason(r, personal).contains("desligada"));
    }

    @Test void withoutFallbackOnlyTheChosenMachine() {
        AgentRun r = run(me, company, false);
        busy.put(company.getId(), 1L);
        assertFalse(dispatch.lookup().shouldTake(r, personal));
    }

    @Test void raisingTheLimitLetsTheSameMachineTakeMore() {
        busy.put(company.getId(), 1L);
        assertTrue(dispatch.lookup().full(company));
        company.setMaxRuns(2);
        assertFalse(dispatch.lookup().full(company));
    }

    @Test void noTargetGoesToTheFirstAvailableInOrder() {
        AgentRun r = run(me, null, true);
        assertTrue(dispatch.lookup().shouldTake(r, company));   // oldest own machine first
        assertFalse(dispatch.lookup().shouldTake(r, personal));
        when(prefs.findByTenantIdAndUserIdOrderByPositionAsc(tenant, me)).thenReturn(List.of(
                RunnerPreference.builder().runnerId(personal.getId()).position(0).build()));
        assertTrue(dispatch.lookup().shouldTake(r, personal));   // the user's default now
    }

    /** Regression: a machine shared with the tenant no longer takes runs of people who did not choose it. */
    @Test void sharedMachineOnlyForWhoChoseItOrHasNoMachine() {
        assertFalse(dispatch.lookup().shouldTake(run(me, null, true), shared));
        assertTrue(dispatch.lookup().shouldTake(run(other, null, true), shared));   // no machine of their own: as before
        assertTrue(dispatch.lookup().shouldTake(run(me, shared, true), shared));    // chosen in Play
        when(prefs.findByTenantIdAndUserIdOrderByPositionAsc(tenant, me)).thenReturn(List.of(
                RunnerPreference.builder().runnerId(shared.getId()).position(0).build()));
        assertTrue(dispatch.lookup().shouldTake(run(me, null, true), shared));      // put in their order
    }

    @Test void machineOfAnotherCustomerIsSkipped() {
        AgentRunner bound = machine("cliente-x", me, false, UUID.randomUUID(), 4); // oldest: first in my order
        AgentRun r = run(me, null, true);
        r.setCustomerId(UUID.randomUUID());
        assertTrue(dispatch.lookup().shouldTake(r, company));
        assertFalse(dispatch.lookup().available(bound, r));
    }

    @Test void projectDefaultComesBeforeTheGeneralOrder() {
        UUID project = UUID.randomUUID();
        assertEquals(company.getId(), dispatch.lookup().defaultTarget(tenant, me, project));
        when(projectDefaults.findByTenantIdAndUserIdAndProjectId(tenant, me, project)).thenReturn(Optional.of(
                RunnerProjectDefault.builder().runnerId(personal.getId()).build()));
        assertEquals(personal.getId(), dispatch.lookup().defaultTarget(tenant, me, project));
        assertEquals(company.getId(), dispatch.lookup().defaultTarget(tenant, me, UUID.randomUUID())); // other projects: the order
        assertEquals(company.getId(), dispatch.lookup().defaultTarget(tenant, me, null));
        // a project default pointing to a machine the person can no longer use is ignored
        AgentRunner theirs = machine("deles", other, false, null, 0);
        when(projectDefaults.findByTenantIdAndUserIdAndProjectId(tenant, me, project)).thenReturn(Optional.of(
                RunnerProjectDefault.builder().runnerId(theirs.getId()).build()));
        assertEquals(company.getId(), dispatch.lookup().defaultTarget(tenant, me, project));
    }

    @Test void someoneElsesPrivateMachineCannotBeUsed() {
        AgentRunner theirs = machine("deles", other, false, null, 0);
        assertFalse(dispatch.lookup().usableBy(theirs, me));
        assertTrue(dispatch.lookup().usableBy(shared, me));
        assertTrue(dispatch.lookup().order(tenant, me).stream().noneMatch(x -> x.getId().equals(theirs.getId())));
    }
}
