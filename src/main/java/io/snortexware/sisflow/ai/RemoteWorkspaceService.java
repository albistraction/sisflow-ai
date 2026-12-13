package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.snortexware.sisflow.repositories.CustomerRepository;
import io.snortexware.sisflow.repositories.UserProfileRepository;
import io.snortexware.sisflow.services.AuthorizationService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.*;

/**
 * Everything that lets a person work on a run without touching the runner machine:
 * the runner registry (online status, RustDesk ID), the tenant's private RustDesk server, the run's worktree
 * (folders, files, diff, save, commit + push) served by the runner that holds it, and the last diff it reported.
 */
@Service
public class RemoteWorkspaceService {
    static final int ONLINE_SECONDS = 90;
    static final int MAX_DIFF_CHARS = 3_000_000;

    private final AgentRunnerRepository runners;
    private final RemoteAccessSettingsRepository settings;
    private final AgentTokenRepository tokens;
    private final AgentRunRepository runRepository;
    private final AgentRunService runs;
    private final RunnerCommandService commands;
    private final CustomerRepository customers;
    private final UserProfileRepository users;
    private final AuthorizationService authorization;
    private final ObjectMapper mapper;
    private final RepositoryService repositories;

    private final RunnerGitAccountService runnerAccounts;
    private final RunnerDispatchService dispatch;
    private final RunnerPreferenceRepository preferences;
    private final RunnerProjectDefaultRepository projectDefaults;
    private final io.snortexware.sisflow.repositories.ProjectRepository projects;

    public RemoteWorkspaceService(RepositoryService repositories, AgentRunnerRepository runners, RemoteAccessSettingsRepository settings, AgentTokenRepository tokens,
                                  AgentRunRepository runRepository, AgentRunService runs, RunnerCommandService commands,
                                  CustomerRepository customers, UserProfileRepository users, AuthorizationService authorization,
                                  ObjectMapper mapper, RunnerGitAccountService runnerAccounts, RunnerDispatchService dispatch,
                                  RunnerPreferenceRepository preferences, RunnerProjectDefaultRepository projectDefaults,
                                  io.snortexware.sisflow.repositories.ProjectRepository projects) {
        this.projectDefaults = projectDefaults;
        this.projects = projects;
        this.runnerAccounts = runnerAccounts;
        this.dispatch = dispatch;
        this.preferences = preferences;
        this.runners = runners;
        this.settings = settings;
        this.tokens = tokens;
        this.runRepository = runRepository;
        this.runs = runs;
        this.commands = commands;
        this.customers = customers;
        this.users = users;
        this.authorization = authorization;
        this.mapper = mapper;
        this.repositories = repositories;
    }

    // ── Runner registry ──────────────────────────────────────────────────────

    @Transactional
    public AgentRunner hello(AgentToken token, AiDtos.RunnerHelloRequest req) {
        AgentRunner r = runners.findByTokenIdAndName(token.getId(), req.name().trim())
                .orElseGet(() -> AgentRunner.builder().tenantId(token.getTenantId()).tokenId(token.getId()).userId(token.getUserId())
                        .name(req.name().trim()).build());
        r.setHostname(blank(req.hostname()));
        r.setOs(blank(req.os()));
        r.setVersion(blank(req.version()));
        r.setRustdeskId(blank(req.rustdeskId()));
        r.setGhHosts(req.ghHosts() == null ? null : String.join(",", req.ghHosts()));
        r.setLastSeenAt(OffsetDateTime.now());
        return runners.save(r);
    }

    /** Called on every command poll: keeps "online" accurate without writing on each poll. */
    @Transactional
    public void touch(AgentToken token, String name) {
        if (name == null || name.isBlank()) return;
        runners.findByTokenIdAndName(token.getId(), name.trim()).ifPresent(r -> {
            if (r.getLastSeenAt() == null || r.getLastSeenAt().isBefore(OffsetDateTime.now().minusSeconds(30))) {
                r.setLastSeenAt(OffsetDateTime.now());
                runners.save(r);
            }
        });
    }

    /** Own runners and the ones shared with the whole tenant; moderators see every runner of the tenant. */
    @Transactional(readOnly = true)
    public List<AiDtos.RunnerView> list(UUID tenantId, UUID userId) {
        boolean all = authorization.isModeratorOrAbove(userId);
        RunnerDispatchService.Lookup machines = dispatch.lookup();
        List<UUID> order = machines.order(tenantId, userId).stream().map(AgentRunner::getId).toList();
        List<AgentRun> active = runRepository.findByTenantIdOrderByCreatedAtDesc(tenantId, org.springframework.data.domain.PageRequest.of(0, 200))
                .stream().filter(r -> !r.getStatus().isTerminal() && r.getClaimedByTokenId() != null).toList();
        OffsetDateTime onlineAfter = OffsetDateTime.now().minusSeconds(ONLINE_SECONDS);
        List<AiDtos.RunnerView> out = new ArrayList<>();
        for (AgentRunner r : runners.findByTenantIdOrderByLastSeenAtDesc(tenantId)) {
            AgentToken t = tokens.findById(r.getTokenId()).orElse(null);
            if (t == null || t.getRevokedAt() != null) continue;
            boolean mine = r.getUserId().equals(userId);
            if (!all && !mine && !t.isTenantWide()) continue;
            boolean privateDetails = !mine && !all; // a shared machine: no RustDesk id or host details for everyone
            AgentRun run = active.stream().filter(a -> r.getTokenId().equals(a.getClaimedByTokenId())
                    && r.getName().equalsIgnoreCase(Objects.requireNonNullElse(a.getRunnerHost(), ""))).findFirst().orElse(null);
            String customer = t.getCustomerId() == null ? null
                    : customers.findByIdAndTenant_Id(t.getCustomerId(), tenantId).map(c -> c.getName()).orElse(null);
            String owner = users.findById(r.getUserId()).map(u -> u.getName()).orElse(null);
            int position = order.indexOf(r.getId());
            out.add(new AiDtos.RunnerView(r.getId(), r.getName(), privateDetails ? null : r.getHostname(), r.getOs(), r.getVersion(),
                    privateDetails ? null : r.getRustdeskId(),
                    r.getLastSeenAt() != null && r.getLastSeenAt().isAfter(onlineAfter), r.getLastSeenAt(), t.getName(), customer, owner,
                    r.getUserId().equals(userId), run == null ? null : run.getId(), run == null ? null : run.getItemKey(),
                    run == null ? null : run.getTitle(),
                    r.getUserId().equals(userId) ? runnerAccounts.chosen(r.getId()) : Map.of(),
                    Math.max(1, r.getMaxRuns()), machines.busy(r), position < 0 ? null : position, t.isTenantWide() && !mine));
        }
        return out;
    }

    /** How many runs a machine executes at the same time: its owner or an admin. */
    @Transactional
    public List<AiDtos.RunnerView> setMaxRuns(UUID tenantId, UUID userId, UUID runnerId, int maxRuns) {
        AgentRunner r = runners.findByIdAndTenantId(runnerId, tenantId).orElseThrow(() -> AiException.notFound("RUNNER"));
        if (!r.getUserId().equals(userId) && !authorization.isAdminOrAbove(userId)) throw AiException.forbidden();
        r.setMaxRuns(Math.max(1, Math.min(RunnerDispatchService.MAX_RUNS_LIMIT, maxRuns)));
        runners.save(r);
        return list(tenantId, userId);
    }

    /** The caller's default machine per project. */
    @Transactional(readOnly = true)
    public List<AiDtos.RunnerProjectDefaultView> projectDefaults(UUID tenantId, UUID userId) {
        List<AiDtos.RunnerProjectDefaultView> out = new ArrayList<>();
        for (RunnerProjectDefault d : projectDefaults.findByTenantIdAndUserId(tenantId, userId)) {
            var p = projects.findByIdAndTenantId(d.getProjectId(), tenantId).orElse(null);
            var r = runners.findByIdAndTenantId(d.getRunnerId(), tenantId).orElse(null);
            if (p != null && r != null) out.add(new AiDtos.RunnerProjectDefaultView(p.getId(), p.getName(), r.getId(), r.getName()));
        }
        out.sort(java.util.Comparator.comparing(AiDtos.RunnerProjectDefaultView::projectName, String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    /** Sets (or, with no machine, removes) the caller's default machine for a project: one of the machines they may use. */
    @Transactional
    public List<AiDtos.RunnerProjectDefaultView> setProjectDefault(UUID tenantId, UUID userId, UUID projectId, UUID runnerId) {
        projects.findByIdAndTenantId(projectId, tenantId).orElseThrow(() -> AiException.notFound("PROJECT"));
        Optional<RunnerProjectDefault> current = projectDefaults.findByTenantIdAndUserIdAndProjectId(tenantId, userId, projectId);
        if (runnerId == null) {
            current.ifPresent(projectDefaults::delete);
        } else {
            RunnerDispatchService.Lookup machines = dispatch.lookup();
            runners.findByIdAndTenantId(runnerId, tenantId).filter(r -> machines.usableBy(r, userId)).orElseThrow(() -> AiException.notFound("RUNNER"));
            RunnerProjectDefault d = current.orElseGet(() -> RunnerProjectDefault.builder().tenantId(tenantId).userId(userId).projectId(projectId).build());
            d.setRunnerId(runnerId);
            projectDefaults.save(d);
        }
        return projectDefaults(tenantId, userId);
    }

    /** The caller's order of preference (the first is their default machine): own machines and machines shared with the tenant. */
    @Transactional
    public List<AiDtos.RunnerView> setOrder(UUID tenantId, UUID userId, List<UUID> runnerIds) {
        RunnerDispatchService.Lookup machines = dispatch.lookup();
        List<UUID> ids = runnerIds.stream().distinct().toList();
        for (UUID id : ids)
            runners.findByIdAndTenantId(id, tenantId).filter(r -> machines.usableBy(r, userId)).orElseThrow(() -> AiException.notFound("RUNNER"));
        preferences.deleteByTenantIdAndUserId(tenantId, userId);
        preferences.flush();
        for (int i = 0; i < ids.size(); i++)
            preferences.save(RunnerPreference.builder().tenantId(tenantId).userId(userId).runnerId(ids.get(i)).position(i).build());
        return list(tenantId, userId);
    }

    /** The runner (machine) that executed a run, if it ever reported itself. */
    @Transactional(readOnly = true)
    public Optional<AiDtos.RunnerView> runnerOf(UUID tenantId, UUID userId, UUID runId) {
        AgentRun run = runs.get(tenantId, runId);
        if (run.getClaimedByTokenId() == null || run.getRunnerHost() == null) return Optional.empty();
        return list(tenantId, userId).stream().filter(v -> runners.findByIdAndTenantId(v.id(), tenantId)
                .map(r -> r.getTokenId().equals(run.getClaimedByTokenId()) && r.getName().equalsIgnoreCase(run.getRunnerHost())).orElse(false))
                .findFirst();
    }

    // ── Private RustDesk server ──────────────────────────────────────────────

    public AiDtos.RemoteAccessView remoteAccess(UUID tenantId) {
        RemoteAccessSettings s = settings.findById(tenantId).orElse(null);
        if (s == null) return new AiDtos.RemoteAccessView(null, null, null, null, null, null, null, false);
        return new AiDtos.RemoteAccessView(s.getIdServer(), s.getRelayServer(), s.getApiServer(), s.getPublicKey(), s.getWebClientUrl(),
                s.getLinkTemplate(), s.getConfigString(), s.getIdServer() != null || s.getWebClientUrl() != null);
    }

    @Transactional
    public AiDtos.RemoteAccessView saveRemoteAccess(UUID tenantId, UUID userId, AiDtos.SaveRemoteAccessRequest req) {
        if (!authorization.isAdminOrAbove(userId)) throw AiException.forbidden();
        RemoteAccessSettings s = settings.findById(tenantId).orElseGet(() -> RemoteAccessSettings.builder().tenantId(tenantId).build());
        s.setIdServer(blank(req.idServer()));
        s.setRelayServer(blank(req.relayServer()));
        s.setApiServer(blank(req.apiServer()));
        s.setPublicKey(blank(req.publicKey()));
        s.setWebClientUrl(blank(req.webClientUrl()) == null ? null : req.webClientUrl().trim().replaceAll("/+$", ""));
        s.setLinkTemplate(blank(req.linkTemplate()));
        s.setConfigString(blank(req.configString()));
        s.setUpdatedAt(OffsetDateTime.now());
        settings.save(s);
        return remoteAccess(tenantId);
    }

    // ── Screen (WebRTC, peer to peer) ─────────────────────────────────────────

    /** Viewing and controlling a machine's screen: only the runner's owner or an admin. */
    @Transactional
    public RunnerCommand screen(UUID tenantId, UUID userId, UUID runnerId, AiDtos.ScreenRequest req) {
        AgentRunner r = runners.findByIdAndTenantId(runnerId, tenantId).orElseThrow(() -> AiException.notFound("RUNNER"));
        if (!r.getUserId().equals(userId) && !authorization.isAdminOrAbove(userId)) throw AiException.forbidden();
        AgentToken t = tokens.findById(r.getTokenId()).orElse(null);
        if (t == null || t.getRevokedAt() != null) throw AiException.notFound("RUNNER");
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("offer", Map.of("type", "offer", "sdp", req.sdp()));
        payload.put("viewer", users.findById(userId).map(u -> u.getName()).orElse("SisFlow"));
        return commands.enqueueForRunner(r, userId, RunnerCommand.Type.SCREEN, payload);
    }

    // ── Worktree of a run, served by its runner ──────────────────────────────

    /** Read operations: anyone who can see the run. Writes (save, commit/push): who started it, or a moderator. */
    @Transactional
    public RunnerCommand request(UUID tenantId, UUID userId, UUID runId, RunnerCommand.Type type, AiDtos.WorkspaceRequest req) {
        AgentRun run = runs.get(tenantId, runId);
        boolean write = type == RunnerCommand.Type.WS_WRITE || type == RunnerCommand.Type.WS_COMMIT;
        if (write && !run.getStartedBy().equals(userId) && !authorization.isModeratorOrAbove(userId)) throw AiException.forbidden();
        if (write && !run.getStatus().isTerminal()) throw AiException.conflict("RUN_STILL_ACTIVE");
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("runId", run.getId().toString());
        payload.put("workspaceKey", run.getWorkspaceKey() != null ? run.getWorkspaceKey() : run.getId().toString());
        payload.put("branch", run.getBranchName());
        payload.put("baseBranch", run.getBaseBranch());
        payload.put("itemKey", run.getItemKey());
        payload.put("repository", run.getRepository());
        if (run.getRepositoryId() != null) repositories.find(tenantId, run.getRepositoryId()).ifPresent(r -> payload.put("repositorySlug", r.getSlug()));
        if (req != null) {
            String path = blank(req.path());
            if (path != null) {
                path = path.replace('\\', '/').replaceAll("^/+", "");
                if (path.contains("\0") || Arrays.asList(path.split("/")).contains("..")) throw AiException.badRequest("WORKSPACE_PATH_INVALID");
                payload.put("path", path);
            }
            if (type == RunnerCommand.Type.WS_WRITE) {
                if (path == null) throw AiException.badRequest("WORKSPACE_PATH_REQUIRED");
                payload.put("content", req.content() == null ? "" : req.content());
            }
            if (type == RunnerCommand.Type.WS_COMMIT) {
                payload.put("message", blank(req.message()) != null ? req.message().trim() : run.getItemKey() + ": ajustes pelo SisFlow");
                payload.put("push", req.push() == null || req.push());
            }
        }
        return commands.enqueueForRun(run, userId, type, payload);
    }

    @Transactional
    public AiDtos.CommandView command(UUID tenantId, UUID userId, UUID commandId) {
        RunnerCommand c = commands.get(tenantId, userId, commandId);
        return new AiDtos.CommandView(c.getId(), c.getType().name(), c.getStatus().name(), commands.result(c), c.getError());
    }

    // ── Diff snapshot (kept after the worktree is gone) ──────────────────────

    @Transactional
    public void saveDiff(AgentToken token, UUID runId, JsonNode diff) {
        AgentRun run = runs.forRunner(token, runId);
        String json = diff == null ? null : diff.toString();
        if (json != null && json.length() > MAX_DIFF_CHARS) throw AiException.badRequest("DIFF_TOO_LARGE");
        run.setDiffSnapshot(json);
        run.setDiffUpdatedAt(OffsetDateTime.now());
        runRepository.save(run);
    }

    public JsonNode diff(UUID tenantId, UUID runId) {
        AgentRun run = runs.get(tenantId, runId);
        if (run.getDiffSnapshot() == null) return null;
        try {
            com.fasterxml.jackson.databind.node.ObjectNode node = (com.fasterxml.jackson.databind.node.ObjectNode) mapper.readTree(run.getDiffSnapshot());
            node.put("capturedAt", run.getDiffUpdatedAt() == null ? null : run.getDiffUpdatedAt().toString());
            return node;
        } catch (Exception e) {
            return null;
        }
    }

    private static String blank(String s) { return s == null || s.isBlank() ? null : s.trim(); }
}
