package io.snortexware.sisflow.ai;

import org.springframework.stereotype.Service;

import java.time.OffsetDateTime;
import java.util.*;

/**
 * Which machine executes a queued run.
 *
 * Each user has their machines in an order of preference: the ones they ordered, then their other machines. A run
 * goes to the machine chosen in Play (by default the first in the starter's order). When that machine is full or
 * offline and the run allows it, the next available machine in the starter's order takes it. A machine shared with
 * the whole tenant only takes runs sent to it or of people who put it in their order (or who have no machine at all).
 */
@Service
public class RunnerDispatchService {
    /** Statuses that keep a machine busy (a run waiting for approval still holds its worktree and process). */
    static final List<AgentRun.Status> BUSY = List.of(AgentRun.Status.CLAIMED, AgentRun.Status.RUNNING, AgentRun.Status.WAITING_APPROVAL);
    public static final int MAX_RUNS_LIMIT = 20;

    private final AgentRunnerRepository runners;
    private final AgentTokenRepository tokens;
    private final RunnerPreferenceRepository preferences;
    private final AgentRunRepository runs;
    private final RunnerProjectDefaultRepository projectDefaults;

    public RunnerDispatchService(AgentRunnerRepository runners, AgentTokenRepository tokens, RunnerPreferenceRepository preferences,
                                 AgentRunRepository runs, RunnerProjectDefaultRepository projectDefaults) {
        this.projectDefaults = projectDefaults;
        this.runners = runners;
        this.tokens = tokens;
        this.preferences = preferences;
        this.runs = runs;
    }

    /** A fresh lookup for one decision (caches tokens, busy counts and orders while a claim looks at the queue). */
    public Lookup lookup() { return new Lookup(); }

    public class Lookup {
        private final Map<UUID, Optional<AgentToken>> tokenCache = new HashMap<>();
        private final Map<UUID, Long> busyCache = new HashMap<>();
        private final Map<UUID, List<AgentRunner>> orderCache = new HashMap<>();
        private final Map<UUID, Optional<AgentRunner>> runnerCache = new HashMap<>();

        /** The machine's token, when it is still valid. */
        public Optional<AgentToken> token(AgentRunner r) {
            return tokenCache.computeIfAbsent(r.getTokenId(), id -> tokens.findById(id).filter(t -> t.getRevokedAt() == null));
        }

        public long busy(AgentRunner r) {
            return busyCache.computeIfAbsent(r.getId(), id -> runs.countByClaimedByTokenIdAndRunnerHostIgnoreCaseAndStatusIn(r.getTokenId(), r.getName(), BUSY));
        }

        public boolean full(AgentRunner r) { return busy(r) >= Math.max(1, r.getMaxRuns()); }

        public boolean online(AgentRunner r) {
            return r.getLastSeenAt() != null && r.getLastSeenAt().isAfter(OffsetDateTime.now().minusSeconds(RemoteWorkspaceService.ONLINE_SECONDS));
        }

        /** A user may send runs to (and order) their own machines and machines shared with the whole tenant. */
        public boolean usableBy(AgentRunner r, UUID userId) {
            return token(r).map(t -> r.getUserId().equals(userId) || t.isTenantWide()).orElse(false);
        }

        /** The user's machines in order of preference: the ones they ordered, then their other machines (oldest first). */
        public List<AgentRunner> order(UUID tenantId, UUID userId) {
            return orderCache.computeIfAbsent(userId, u -> {
                List<AgentRunner> out = new ArrayList<>();
                for (RunnerPreference p : preferences.findByTenantIdAndUserIdOrderByPositionAsc(tenantId, u))
                    runners.findByIdAndTenantId(p.getRunnerId(), tenantId).filter(r -> usableBy(r, u)).ifPresent(out::add);
                for (AgentRunner r : runners.findByTenantIdAndUserIdOrderByCreatedAtAsc(tenantId, u))
                    if (out.stream().noneMatch(x -> x.getId().equals(r.getId())) && usableBy(r, u)) out.add(r);
                return out;
            });
        }

        /**
         * The machine a run goes to when Play does not choose one: the person's default for the project, else the first
         * machine in their order (null when they have none).
         */
        public UUID defaultTarget(UUID tenantId, UUID userId, UUID projectId) {
            if (projectId != null) {
                Optional<AgentRunner> forProject = projectDefaults.findByTenantIdAndUserIdAndProjectId(tenantId, userId, projectId)
                        .flatMap(d -> runner(d.getRunnerId())).filter(r -> r.getTenantId().equals(tenantId) && usableBy(r, userId));
                if (forProject.isPresent()) return forProject.get().getId();
            }
            return order(tenantId, userId).stream().findFirst().map(AgentRunner::getId).orElse(null);
        }

        Optional<AgentRunner> runner(UUID id) { return runnerCache.computeIfAbsent(id, runners::findById); }

        /** Could this machine take the run right now: valid token, online, room left, and allowed to see the run. */
        public boolean available(AgentRunner r, AgentRun run) {
            AgentToken t = token(r).orElse(null);
            if (t == null || !online(r) || full(r)) return false;
            if (!t.isTenantWide() && !t.getUserId().equals(run.getStartedBy())) return false;
            return t.getCustomerId() == null || run.getCustomerId() == null || t.getCustomerId().equals(run.getCustomerId());
        }

        /** The machines that may take the run, in order: the target first, then (with fallback) the starter's order. */
        public List<AgentRunner> line(AgentRun run) {
            AgentRunner target = run.getTargetRunnerId() == null ? null : runner(run.getTargetRunnerId()).orElse(null);
            List<AgentRunner> line = new ArrayList<>();
            if (target != null) line.add(target);
            if (target == null || run.isAllowFallback())
                for (AgentRunner r : order(run.getTenantId(), run.getStartedBy()))
                    if (target == null || !r.getId().equals(target.getId())) line.add(r);
            return line;
        }

        /**
         * Whether machine {@code me} (null: an unregistered runner) takes this queued run now: it is the first machine
         * in the run's line that can. A run nobody was chosen for, of someone with no machine, goes to any runner
         * that can see it, as before machines could be chosen.
         */
        public boolean shouldTake(AgentRun run, AgentRunner me) {
            List<AgentRunner> line = line(run);
            if (line.isEmpty()) return run.getTargetRunnerId() == null;
            if (me == null) return false;
            for (AgentRunner r : line) {
                if (r.getId().equals(me.getId())) return true;
                if (available(r, run)) return false;
            }
            return false;
        }

        /** Why the run went to {@code me} and not to its target, for the run's log; null when it went where it was sent. */
        public String fallbackReason(AgentRun run, AgentRunner me) {
            if (run.getTargetRunnerId() == null || run.getTargetRunnerId().equals(me.getId())) return null;
            AgentRunner target = runner(run.getTargetRunnerId()).orElse(null);
            if (target == null) return null;
            String why = token(target).isEmpty() ? "está com o token revogado" : !online(target) ? "está desligada"
                    : full(target) ? "está ocupada (" + busy(target) + "/" + Math.max(1, target.getMaxRuns()) + ")" : "não pode pegar este run";
            return "Passou para a máquina " + me.getName() + " porque " + target.getName() + " " + why + ".";
        }
    }
}
