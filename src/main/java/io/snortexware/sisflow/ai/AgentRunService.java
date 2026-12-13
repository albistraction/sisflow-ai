package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.snortexware.sisflow.entities.Ticket;
import io.snortexware.sisflow.entities.TicketInteraction;
import io.snortexware.sisflow.entities.TicketStatusConfig;
import io.snortexware.sisflow.repositories.TicketInteractionRepository;
import io.snortexware.sisflow.repositories.TicketRepository;
import io.snortexware.sisflow.repositories.TicketStatusConfigRepository;
import io.snortexware.sisflow.repositories.UserProfileRepository;
import io.snortexware.sisflow.services.AuthorizationService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.time.OffsetDateTime;
import java.util.*;

@Slf4j
@Service
public class AgentRunService {
    /** Placeholder bound when a query's customer filter is disabled (avoids binding a typeless NULL on PostgreSQL). */
    static final UUID NO_CUSTOMER = new UUID(0L, 0L);
    private static final List<AgentRun.Status> ACTIVE = List.of(AgentRun.Status.QUEUED, AgentRun.Status.CLAIMED,
            AgentRun.Status.RUNNING, AgentRun.Status.WAITING_APPROVAL);

    private final AgentRunRepository runs;
    private final AgentRunEventRepository events;
    private final AgentWorkflowService workflowService;
    private final AdoConnectionService adoConnections;
    private final AdoClient ado;
    private final TicketRepository tickets;
    private final TicketStatusConfigRepository statuses;
    private final TicketInteractionRepository interactions;
    private final UserProfileRepository users;
    private final AuthorizationService authorization;
    private final ObjectMapper mapper;
    private final RepositoryService repositories;
    private final GitAccountService gitAccounts;
    private final GitHubClient github;
    private final io.snortexware.sisflow.repositories.ProjectRepository projects;
    private final RunNotifier notifier;
    private final TaskContextService taskContext;
    private final AgentRunnerRepository runnerRepo;
    private final RunnerDispatchService dispatch;
    private final RunnerGitAccountService runnerAccounts;
    private final String appBaseUrl;
    private final int staleMinutes;

    public AgentRunService(AgentRunRepository runs, AgentRunEventRepository events, AgentWorkflowService workflowService,
                           AdoConnectionService adoConnections, AdoClient ado, TicketRepository tickets,
                           TicketStatusConfigRepository statuses, TicketInteractionRepository interactions,
                           UserProfileRepository users, AuthorizationService authorization, ObjectMapper mapper,
                           RepositoryService repositories, GitAccountService gitAccounts, GitHubClient github,
                           io.snortexware.sisflow.repositories.ProjectRepository projects, RunNotifier notifier,
                           TaskContextService taskContext, RunnerGitAccountService runnerAccounts,
                           AgentRunnerRepository runnerRepo, RunnerDispatchService dispatch,
                           @Value("${app.base.url:http://localhost:3000}") String appBaseUrl,
                           @Value("${ai.runner.stale-minutes:10}") int staleMinutes) {
        this.runs = runs;
        this.events = events;
        this.workflowService = workflowService;
        this.adoConnections = adoConnections;
        this.ado = ado;
        this.tickets = tickets;
        this.statuses = statuses;
        this.interactions = interactions;
        this.users = users;
        this.authorization = authorization;
        this.mapper = mapper;
        this.repositories = repositories;
        this.gitAccounts = gitAccounts;
        this.github = github;
        this.projects = projects;
        this.notifier = notifier;
        this.taskContext = taskContext;
        this.runnerRepo = runnerRepo;
        this.dispatch = dispatch;
        this.runnerAccounts = runnerAccounts;
        this.appBaseUrl = appBaseUrl.replaceAll("/+$", "");
        this.staleMinutes = staleMinutes;
    }

    // ── Start ("play") ────────────────────────────────────────────────────────

    @Transactional
    public AgentRun start(UUID tenantId, UUID userId, AiDtos.StartRunRequest req) { return start(tenantId, userId, req, null); }

    /** customerScope: set for an agent token bound to one customer; it reaches only that customer's projects. */
    @Transactional
    public AgentRun start(UUID tenantId, UUID userId, AiDtos.StartRunRequest req, UUID customerScope) {
        if (!authorization.isDeveloperOrAbove(userId)) throw AiException.forbidden();
        AgentWorkflow workflow = workflowService.resolveForRun(tenantId, userId, req.workflowId());
        AdoConnection connection = req.adoConnectionId() == null ? null : adoConnections.get(tenantId, req.adoConnectionId());
        if (connection != null && !connection.isEnabled()) throw AiException.badRequest("ADO_CONNECTION_DISABLED");

        AgentRun.AgentRunBuilder run = AgentRun.builder().tenantId(tenantId).startedBy(userId)
                .workflowId(workflow.getId()).workflowName(workflow.getName()).workflowSnapshot(workflowService.snapshot(workflow))
                .status(AgentRun.Status.QUEUED).extraInstructions(blank(req.extraInstructions()));

        String key;
        String title;
        io.snortexware.sisflow.entities.Project project = null;
        if (req.ticketId() != null || req.ticketCode() != null) {
            Ticket ticket = req.ticketId() != null
                    ? tickets.findByIdAndTenantId(req.ticketId(), tenantId).orElseThrow(() -> AiException.notFound("TICKET"))
                    : tickets.findByCodeAndCustomer_Tenant_Id(req.ticketCode(), tenantId).orElseThrow(() -> AiException.notFound("TICKET"));
            authorization.validateCanViewTicket(userId, ticket);
            ensureNoActiveRun(tenantId, userId, r -> ticket.getId().equals(r.getTicketId()));
            project = ticket.getProject();
            // A card mirrored from Azure DevOps is known by its work item id there, not by the SisFlow code.
            Long azureId = AdoItemService.isLinked(ticket) ? Long.valueOf(ticket.getExternalId()) : null;
            key = WorkflowDefinition.itemKey(workflow.getKeyPattern(), azureId, ticket.getCode(), project == null ? null : project.getProjectKey());
            title = ticket.getTitle();
            run.source(AgentRun.Source.SISFLOW).ticketId(ticket.getId()).taskContext(taskContext.forTicket(tenantId, ticket, key))
                    .adoConnectionId(connection == null ? null : connection.getId());
        } else if (connection != null && req.adoWorkItemId() != null) {
            AdoClient.WorkItem wi = ado.getWorkItem(connection, req.adoWorkItemId());
            ensureNoActiveRun(tenantId, userId, r -> connection.getId().equals(r.getAdoConnectionId())
                    && Objects.equals(r.getAdoWorkItemId(), wi.id()));
            if (connection.getProjectId() != null) project = projects.findByIdAndTenantId(connection.getProjectId(), tenantId).orElse(null);
            key = WorkflowDefinition.itemKey(workflow.getKeyPattern(), wi.id(), null, project == null ? null : project.getProjectKey());
            title = wi.title() == null ? "Work item " + wi.id() : wi.title();
            run.source(AgentRun.Source.ADO).adoConnectionId(connection.getId()).adoWorkItemId(wi.id())
                    .taskContext(taskContext.forAdoItem(connection, wi, key));
        } else if (req.projectId() != null) {
            // No card: the run works on the project as a whole (documentation, audits, chores).
            io.snortexware.sisflow.entities.Project p = projects.findByIdAndTenantId(req.projectId(), tenantId)
                    .orElseThrow(() -> AiException.notFound("PROJECT"));
            io.snortexware.sisflow.entities.Customer owner = RepositoryService.customerOf(p);
            if (customerScope != null && (owner == null || !customerScope.equals(owner.getId()))) throw AiException.notFound("PROJECT");
            String clean = p.getProjectKey() == null ? "" : p.getProjectKey().replaceAll("[^A-Za-z0-9]", "");
            String prefix = (clean.isEmpty() ? "PROJ" : clean) + "-";
            ensureNoActiveRun(tenantId, userId, r -> r.getSource() == AgentRun.Source.PROJECT
                    && workflow.getId().equals(r.getWorkflowId()) && r.getItemKey().startsWith(prefix));
            project = p;
            key = prefix + java.time.format.DateTimeFormatter.ofPattern("yyyyMMdd-HHmm")
                    .format(java.time.LocalDateTime.now(java.time.ZoneOffset.UTC));
            title = blank(req.title()) != null ? req.title().trim() : workflow.getName() + " — " + p.getName();
            run.source(AgentRun.Source.PROJECT).taskContext(taskContext.forProject(p, key, title));
        } else {
            throw AiException.badRequest("RUN_SOURCE_REQUIRED");
        }

        // Repository: the one chosen in Play, else the project's default; legacy free-text name as a last resort.
        io.snortexware.sisflow.entities.ScmIntegration repo = req.repositoryId() != null ? repositories.get(tenantId, req.repositoryId())
                : project != null ? repositories.defaultFor(tenantId, project.getId()).orElse(null) : null;
        if (project == null && repo != null) project = repo.getProject();
        io.snortexware.sisflow.entities.Customer customer = RepositoryService.customerOf(project);
        String repository = repo != null ? repo.getSlug() : blank(req.repository()) != null ? req.repository().trim()
                : connection != null ? connection.getDefaultRepository() : null;
        String baseBranch = blank(req.baseBranch()) != null ? req.baseBranch().trim()
                : repo != null ? repo.getDefaultBranch()
                : connection != null ? connection.getDefaultTargetBranch() : null;
        // Machine: the one chosen in Play, else the starter's default for the project, else the first in their order;
        // anyRunner = the first available of their machines.
        RunnerDispatchService.Lookup machines = dispatch.lookup();
        UUID target;
        if (req.runnerId() != null) {
            target = runnerRepo.findByIdAndTenantId(req.runnerId(), tenantId).filter(r -> machines.usableBy(r, userId))
                    .orElseThrow(() -> AiException.notFound("RUNNER")).getId();
        } else if (Boolean.TRUE.equals(req.anyRunner())) {
            target = null;
        } else {
            target = machines.defaultTarget(tenantId, userId, project == null ? null : project.getId());
        }
        run.targetRunnerId(target).allowFallback(req.allowFallback() == null || req.allowFallback());
        AgentRun saved = runs.save(run.itemKey(key).title(truncate(title, 500)).repository(repository).baseBranch(baseBranch)
                .repositoryId(repo == null ? null : repo.getId()).customerId(customer == null ? null : customer.getId())
                .branchName(branchName(workflow.getBranchPattern(), key, title)).build());
        String who = users.findById(userId).map(u -> u.getName() != null ? u.getName() : "usuário").orElse("usuário");
        log(saved.getId(), null, "INFO", "STATUS", "Run enfileirado por " + who + " com o workflow \"" + workflow.getName() + "\". Aguardando um runner.");
        return saved;
    }

    /** The machine that ran a run (its worktree is there), else where it was sent: a new attempt goes there first. */
    private UUID previousMachine(AgentRun old) {
        if (old.getClaimedByTokenId() != null && old.getRunnerHost() != null) {
            Optional<AgentRunner> r = runnerRepo.findByTokenIdAndName(old.getClaimedByTokenId(), old.getRunnerHost());
            if (r.isPresent()) return r.get().getId();
        }
        return old.getTargetRunnerId();
    }

    private void ensureNoActiveRun(UUID tenantId, UUID userId, java.util.function.Predicate<AgentRun> sameItem) {
        boolean busy = runs.findByTenantIdAndStartedByAndStatusInOrderByCreatedAtDesc(tenantId, userId, ACTIVE).stream().anyMatch(sameItem);
        if (busy) throw AiException.conflict("RUN_ALREADY_ACTIVE");
    }

    // ── User actions ──────────────────────────────────────────────────────────

    public AgentRun get(UUID tenantId, UUID id) {
        return runs.findByIdAndTenantId(id, tenantId).orElseThrow(() -> AiException.notFound("RUN"));
    }

    public List<AgentRun> list(UUID tenantId, UUID ticketId, int limit) {
        if (ticketId != null) return runs.findByTenantIdAndTicketIdOrderByCreatedAtDesc(tenantId, ticketId);
        return runs.findByTenantIdOrderByCreatedAtDesc(tenantId, PageRequest.of(0, Math.min(Math.max(limit, 1), 200)));
    }

    public List<AiDtos.EventView> events(UUID tenantId, UUID runId, long afterId) {
        get(tenantId, runId);
        return events.findTop500ByRunIdAndIdGreaterThanOrderByIdAsc(runId, afterId).stream().map(AiDtos.EventView::of).toList();
    }

    @Transactional
    public AgentRun cancel(UUID tenantId, UUID userId, UUID id) {
        AgentRun run = get(tenantId, id);
        requireOwnerOrModerator(run, userId);
        if (run.getStatus().isTerminal()) return run;
        finish(run, AgentRun.Status.CANCELED, null, "Cancelado pelo usuário");
        log(run.getId(), null, "WARN", "STATUS", "Run cancelado. O runner interrompe no próximo heartbeat.");
        return run;
    }

    @Transactional
    public AgentRun approve(UUID tenantId, UUID userId, UUID id) {
        AgentRun run = get(tenantId, id);
        requireOwnerOrModerator(run, userId);
        if (run.getStatus() != AgentRun.Status.WAITING_APPROVAL) throw AiException.conflict("RUN_NOT_WAITING_APPROVAL");
        run.setStatus(AgentRun.Status.RUNNING);
        run.setApprovedBy(userId);
        runs.save(run);
        log(run.getId(), run.getCurrentStep(), "INFO", "APPROVAL", "Aprovado. O runner continua o workflow.");
        return run;
    }

    @Transactional
    public AgentRun retry(UUID tenantId, UUID userId, UUID id, boolean restart) {
        AgentRun old = get(tenantId, id);
        requireOwnerOrModerator(old, userId);
        if (!old.getStatus().isTerminal()) throw AiException.conflict("RUN_STILL_ACTIVE");
        List<String> names = stepNames(old);
        // Continue from the step that failed/was canceled; a succeeded run (or an explicit restart) starts over.
        int from = restart || old.getStatus() == AgentRun.Status.SUCCEEDED ? 0 : Math.max(0, Math.min(old.getCurrentStep(), names.size() - 1));
        // The attempt died before starting that step (e.g. workspace error): keep the point it was resuming from.
        if (from > 0 && !stepReached(old.getId(), from)) from = Math.min(old.getResumeFromStep(), from);
        AgentRun copy = runs.save(AgentRun.builder().tenantId(tenantId).startedBy(userId).workflowId(old.getWorkflowId())
                .workflowName(old.getWorkflowName()).workflowSnapshot(old.getWorkflowSnapshot()).source(old.getSource())
                .ticketId(old.getTicketId()).adoConnectionId(old.getAdoConnectionId()).adoWorkItemId(old.getAdoWorkItemId())
                .itemKey(old.getItemKey()).title(old.getTitle()).taskContext(old.getTaskContext())
                .extraInstructions(old.getExtraInstructions()).repository(old.getRepository()).baseBranch(old.getBaseBranch())
                .repositoryId(old.getRepositoryId() != null ? old.getRepositoryId() : lateRepository(old).map(r -> r.getId()).orElse(null))
                .customerId(old.getCustomerId())
                .branchName(old.getBranchName()).status(AgentRun.Status.QUEUED)
                .targetRunnerId(previousMachine(old)).allowFallback(true)
                .retryOfRunId(old.getId()).resumeFromStep(from)
                .workspaceKey(old.getWorkspaceKey() != null ? old.getWorkspaceKey() : old.getId().toString())
                .agentSessionId(from > 0 ? old.getAgentSessionId() : null)
                .pullRequestUrl(from > 0 ? old.getPullRequestUrl() : null)
                .resultSummary(from > 0 ? old.getResultSummary() : null)
                .currentStep(from).build());
        if (from == 0) {
            log(copy.getId(), null, "INFO", "STATUS", "Nova tentativa do run " + old.getId() + ", do primeiro passo.");
        } else {
            log(copy.getId(), null, "INFO", "STATUS", "Nova tentativa do run " + old.getId() + ", continuando do passo " + (from + 1) + " (" + names.get(from) + ").");
            for (int i = 0; i < from; i++)
                log(copy.getId(), i, "INFO", "STEP_SUCCEEDED", "✔ " + names.get(i) + " (aproveitado da tentativa anterior)");
        }
        return copy;
    }

    /**
     * "Pedir ajuste": a new run that keeps working on the same branch/worktree and Claude session with one instruction,
     * then commits and pushes (the open PR updates by itself).
     */
    @Transactional
    public AgentRun followUp(UUID tenantId, UUID userId, UUID id, String instruction, boolean commitAndPush) {
        AgentRun old = get(tenantId, id);
        requireOwnerOrModerator(old, userId);
        if (!old.getStatus().isTerminal()) throw AiException.conflict("RUN_STILL_ACTIVE");
        JsonNode previous = workflowService.readTree(old.getWorkflowSnapshot());
        com.fasterxml.jackson.databind.node.ObjectNode wf = mapper.createObjectNode();
        for (String k : List.of("permissionMode", "allowedTools", "model", "systemPrompt", "mcpServers", "githubMcp", "sisflowMcp", "useWorktree"))
            if (previous != null && previous.hasNonNull(k)) wf.set(k, previous.get(k));
        com.fasterxml.jackson.databind.node.ArrayNode steps = wf.putArray("steps");
        steps.addObject().put("type", "AGENT").put("name", "Ajuste solicitado").put("prompt", instruction.trim());
        if (commitAndPush && (previous == null || !previous.has("useWorktree") || previous.get("useWorktree").asBoolean(true))) {
            steps.addObject().put("type", "GIT_COMMIT").put("name", "Commit").put("message", "{key}: ajuste solicitado no SisFlow");
            steps.addObject().put("type", "GIT_PUSH").put("name", "Push");
        }
        AgentRun copy = runs.save(AgentRun.builder().tenantId(tenantId).startedBy(userId).workflowId(old.getWorkflowId())
                .workflowName("Ajuste: " + old.getWorkflowName()).workflowSnapshot(wf.toString()).source(old.getSource())
                .ticketId(old.getTicketId()).adoConnectionId(old.getAdoConnectionId()).adoWorkItemId(old.getAdoWorkItemId())
                .itemKey(old.getItemKey()).title(old.getTitle()).taskContext(old.getTaskContext())
                .extraInstructions(old.getExtraInstructions()).repository(old.getRepository()).baseBranch(old.getBaseBranch())
                .repositoryId(old.getRepositoryId() != null ? old.getRepositoryId() : lateRepository(old).map(r -> r.getId()).orElse(null))
                .customerId(old.getCustomerId()).branchName(old.getBranchName()).status(AgentRun.Status.QUEUED)
                .targetRunnerId(previousMachine(old)).allowFallback(true)
                .retryOfRunId(old.getId()).continueWorkspace(true)
                .workspaceKey(old.getWorkspaceKey() != null ? old.getWorkspaceKey() : old.getId().toString())
                .agentSessionId(old.getAgentSessionId()).pullRequestUrl(old.getPullRequestUrl()).resultSummary(old.getResultSummary())
                .build());
        log(copy.getId(), null, "INFO", "STATUS", "Ajuste pedido sobre o run " + old.getId() + ":\n\n" + instruction.trim());
        return copy;
    }

    /** Repository for a run created without one (before repositories existed): the card's / ADO connection's project default. */
    private Optional<io.snortexware.sisflow.entities.ScmIntegration> lateRepository(AgentRun run) {
        UUID projectId = null;
        if (run.getTicketId() != null) {
            projectId = tickets.findByIdAndTenantId(run.getTicketId(), run.getTenantId())
                    .map(t -> t.getProject() == null ? null : t.getProject().getId()).orElse(null);
        }
        if (projectId == null && run.getAdoConnectionId() != null) {
            projectId = adoConnections.list(run.getTenantId()).stream().filter(c -> c.getId().equals(run.getAdoConnectionId()))
                    .findFirst().map(AdoConnection::getProjectId).orElse(null);
        }
        return projectId == null ? Optional.empty() : repositories.defaultFor(run.getTenantId(), projectId);
    }

    /** The previous attempt really got to step {@code index} (it reported STARTED for it), so earlier steps are done. */
    private boolean stepReached(UUID runId, int index) {
        return events.existsByRunIdAndStepIndexAndKind(runId, index, "STEP_STARTED");
    }

    void requireOwnerOrModerator(AgentRun run, UUID userId) {
        if (!run.getStartedBy().equals(userId) && !authorization.isModeratorOrAbove(userId)) throw AiException.forbidden();
    }

    // ── Runner (agent token) API ──────────────────────────────────────────────

    @Transactional
    public Optional<AgentRun> claim(AgentToken token, String host) {
        // The machine asking: registered on first claim if it never said hello (e.g. "monitor --once").
        AgentRunner me = host == null || host.isBlank() ? null : runnerRepo.findByTokenIdAndName(token.getId(), host.trim())
                .orElseGet(() -> runnerRepo.save(AgentRunner.builder().tenantId(token.getTenantId()).tokenId(token.getId())
                        .userId(token.getUserId()).name(host.trim()).lastSeenAt(OffsetDateTime.now()).build()));
        RunnerDispatchService.Lookup machines = dispatch.lookup();
        if (me != null && machines.full(me)) return Optional.empty();
        List<AgentRun> next = runs.findClaimable(token.getTenantId(), token.getUserId(), token.isTenantWide(),
                token.getCustomerId() == null ? NO_CUSTOMER : token.getCustomerId(), token.getCustomerId() == null, PageRequest.of(0, 50));
        AgentRun run = next.stream().filter(r -> machines.shouldTake(r, me)).findFirst().orElse(null);
        if (run == null) return Optional.empty();
        String moved = me == null ? null : machines.fallbackReason(run, me);
        if (moved != null) log(run.getId(), null, "INFO", "STATUS", moved);
        OffsetDateTime now = OffsetDateTime.now();
        run.setStatus(AgentRun.Status.CLAIMED);
        run.setClaimedByTokenId(token.getId());
        run.setRunnerHost(truncate(host, 255));
        run.setClaimedAt(now);
        run.setHeartbeatAt(now);
        runs.save(run);
        log(run.getId(), null, "INFO", "STATUS", "Run assumido pelo runner " + (host == null ? token.getName() : host) + ".");
        notifier.notify(run, "IA começou a trabalhar", "O runner " + (host == null ? token.getName() : host) + " assumiu \"" + run.getTitle() + "\".");
        return Optional.of(run);
    }

    public AgentRun forRunner(AgentToken token, UUID runId) {
        AgentRun run = get(token.getTenantId(), runId);
        if (!token.getId().equals(run.getClaimedByTokenId())) throw AiException.notFound("RUN");
        return run;
    }

    @Transactional
    public AgentRun heartbeat(AgentToken token, UUID runId) {
        AgentRun run = forRunner(token, runId);
        if (!run.getStatus().isTerminal()) {
            run.setHeartbeatAt(OffsetDateTime.now());
            runs.save(run);
        }
        return run;
    }

    @Transactional
    public void appendEvents(AgentToken token, UUID runId, List<AiDtos.EventInput> input) {
        AgentRun run = forRunner(token, runId);
        for (AiDtos.EventInput e : input) {
            String level = e.level() == null ? "INFO" : e.level().toUpperCase(Locale.ROOT);
            if (!Set.of("DEBUG", "INFO", "WARN", "ERROR").contains(level)) level = "INFO";
            String kind = e.kind() == null ? "LOG" : e.kind().toUpperCase(Locale.ROOT).replaceAll("[^A-Z_]", "");
            log(run.getId(), e.stepIndex(), level, kind.isBlank() ? "LOG" : kind, e.message());
        }
        run.setHeartbeatAt(OffsetDateTime.now());
        runs.save(run);
    }

    @Transactional
    public AgentRun updateStep(AgentToken token, UUID runId, int index, AiDtos.StepUpdateRequest req) {
        AgentRun run = activeForRunner(token, runId);
        int total = stepNames(run).size();
        if (index < 0 || index >= total) throw AiException.badRequest("RUN_STEP_INVALID");
        run.setCurrentStep(index);
        if (run.getStatus() == AgentRun.Status.CLAIMED || run.getStatus() == AgentRun.Status.WAITING_APPROVAL && "STARTED".equals(req.status()))
            run.setStatus(AgentRun.Status.RUNNING);
        run.setHeartbeatAt(OffsetDateTime.now());
        if ("SUCCEEDED".equals(req.status()) && blank(req.summary()) != null) run.setResultSummary(req.summary());
        runs.save(run);
        String name = stepNames(run).get(index);
        String level = "FAILED".equals(req.status()) ? "ERROR" : "SKIPPED".equals(req.status()) ? "WARN" : "INFO";
        String text = switch (req.status()) {
            case "STARTED" -> "▶ Iniciando: " + name;
            case "SUCCEEDED" -> "✔ Concluído: " + name;
            case "SKIPPED" -> "⤼ Ignorado: " + name;
            default -> "✖ Falhou: " + name;
        };
        log(run.getId(), index, level, "STEP_" + req.status(), blank(req.summary()) == null ? text : text + "\n\n" + req.summary());
        return run;
    }

    @Transactional
    public AgentRun requestApproval(AgentToken token, UUID runId, String message) {
        AgentRun run = activeForRunner(token, runId);
        run.setStatus(AgentRun.Status.WAITING_APPROVAL);
        run.setApprovalRequestedAt(OffsetDateTime.now());
        run.setHeartbeatAt(OffsetDateTime.now());
        runs.save(run);
        log(run.getId(), run.getCurrentStep(), "WARN", "APPROVAL", "⏸ Aguardando aprovação: " + (blank(message) == null ? "aprove no app para continuar" : message));
        notifier.notify(run, "Aguardando sua aprovação", blank(message) == null ? "Aprove no app para a IA continuar." : message);
        return run;
    }

    @Transactional
    public void comment(AgentToken token, UUID runId, String markdown) {
        AgentRun run = activeForRunner(token, runId);
        if (run.getSource() == AgentRun.Source.PROJECT) {
            // No card to comment on: the comment stays in the run's log.
            log(run.getId(), run.getCurrentStep(), "INFO", "COMMENT", truncate(markdown, 8000));
            return;
        }
        if (run.getSource() == AgentRun.Source.ADO) {
            ado.addComment(adoConnections.get(run.getTenantId(), run.getAdoConnectionId()), run.getAdoWorkItemId(), markdown);
        } else {
            Ticket ticket = tickets.findByIdAndTenantId(run.getTicketId(), run.getTenantId()).orElseThrow(() -> AiException.notFound("TICKET"));
            interactions.save(TicketInteraction.builder().ticket(ticket)
                    .user(users.findById(token.getUserId()).orElseThrow()).message(markdown).isInternal(true)
                    .channel(TicketInteraction.Channel.SYSTEM).authorType(TicketInteraction.AuthorType.BOT)
                    .createdAt(OffsetDateTime.now()).build());
        }
        log(run.getId(), run.getCurrentStep(), "INFO", "COMMENT", "Comentário publicado no card.");
    }

    @Transactional
    public String setState(AgentToken token, UUID runId, String requested) {
        AgentRun run = activeForRunner(token, runId);
        if (run.getSource() == AgentRun.Source.PROJECT) {
            log(run.getId(), run.getCurrentStep(), "INFO", "STATE", "Run sem card: mudança de estado " + requested + " ignorada.");
            return null;
        }
        if (run.getSource() == AgentRun.Source.ADO) {
            AdoConnection c = adoConnections.get(run.getTenantId(), run.getAdoConnectionId());
            String state = switch (requested.trim()) {
                case "{active}" -> c.getActiveState();
                case "{review}" -> c.getReviewState();
                case "{done}" -> c.getDoneState();
                default -> requested.trim();
            };
            if (state == null || state.isBlank()) {
                log(run.getId(), run.getCurrentStep(), "WARN", "STATE", "Estado " + requested + " não configurado na conexão ADO; ignorado.");
                return null;
            }
            ado.setState(c, run.getAdoWorkItemId(), state);
            log(run.getId(), run.getCurrentStep(), "INFO", "STATE", "Work item movido para \"" + state + "\".");
            return state;
        }
        Ticket ticket = tickets.findByIdAndTenantId(run.getTicketId(), run.getTenantId()).orElseThrow(() -> AiException.notFound("TICKET"));
        List<TicketStatusConfig> all = statuses.findByTenantIdOrderBySortOrder(run.getTenantId());
        TicketStatusConfig target = switch (requested.trim()) {
            case "{active}" -> byCategory(all, TicketStatusConfig.Category.STARTED, false);
            case "{review}" -> byCategory(all, TicketStatusConfig.Category.STARTED, true);
            case "{done}" -> byCategory(all, TicketStatusConfig.Category.COMPLETED, false);
            default -> all.stream().filter(s -> s.getName().equalsIgnoreCase(requested.trim())).findFirst().orElse(null);
        };
        if (target == null) {
            log(run.getId(), run.getCurrentStep(), "WARN", "STATE", "Status \"" + requested + "\" não encontrado; ignorado.");
            return null;
        }
        ticket.setStatus(target);
        if (target.isClosed() && ticket.getClosedAt() == null) ticket.setClosedAt(OffsetDateTime.now());
        tickets.save(ticket);
        log(run.getId(), run.getCurrentStep(), "INFO", "STATE", "Card movido para \"" + target.getName() + "\".");
        return target.getName();
    }

    /** {active}: first STARTED status. {review}: a STARTED status whose name mentions review, else the last STARTED one. */
    private static TicketStatusConfig byCategory(List<TicketStatusConfig> all, TicketStatusConfig.Category category, boolean review) {
        List<TicketStatusConfig> matches = all.stream().filter(s -> s.getCategory() == category && s.getTeam() == null).toList();
        if (matches.isEmpty()) matches = all.stream().filter(s -> s.getCategory() == category).toList();
        if (matches.isEmpty()) return null;
        if (!review) return matches.get(0);
        return matches.stream().filter(s -> s.getName().toLowerCase(Locale.ROOT).matches(".*(review|revis|homolog|qa|test).*"))
                .findFirst().orElse(matches.get(matches.size() - 1));
    }

    @Transactional
    public String openPullRequest(AgentToken token, UUID runId, AiDtos.PullRequestRequest req) {
        AgentRun run = activeForRunner(token, runId);
        String source = blank(req.sourceBranch()) != null ? req.sourceBranch() : run.getBranchName();
        String description = (req.description() == null ? "" : req.description()) + "\n\n---\n🤖 Gerado pela esteira de IA do SisFlow · " + runUrl(run);
        boolean draft = req.draft() == null || req.draft();
        String url;
        if (run.getRepositoryId() != null) {
            io.snortexware.sisflow.entities.ScmIntegration repo = repositories.get(run.getTenantId(), run.getRepositoryId());
            String target = blank(req.targetBranch()) != null ? req.targetBranch()
                    : run.getBaseBranch() != null ? run.getBaseBranch() : repo.getDefaultBranch();
            if (repo.getProvider() == io.snortexware.sisflow.entities.ScmIntegration.Provider.AZURE_REPOS) {
                AdoConnection c = repositories.adoConnectionOf(run.getTenantId(), repo)
                        .orElseThrow(() -> AiException.badRequest("REPOSITORY_ADO_CONNECTION_REQUIRED"));
                String[] orgProject = repo.getRepositoryOwner().split("/", 2);
                Long workItem = run.getSource() == AgentRun.Source.ADO && run.getAdoConnectionId() != null
                        && adoConnections.list(run.getTenantId()).stream().anyMatch(x -> x.getId().equals(run.getAdoConnectionId())
                        && RepositoryService.organizationOf(x).equals(RepositoryService.organizationOf(c))) ? run.getAdoWorkItemId() : null;
                url = ado.createPullRequest(c, orgProject.length == 2 ? orgProject[1] : c.getProjectName(), repo.getRepositoryName(),
                        source, target, req.title(), description, workItem, draft);
            } else {
                // The account chosen for the machine that pushed the branch opens the PR too; else the usual one.
                GitAccount account = runnerAccounts.chosenForRun(run, token, repo.getHost()).filter(GitAccountService::serverUsable)
                        .or(() -> repositories.accountFor(repo, run.getTenantId(), run.getStartedBy()).filter(GitAccountService::serverUsable))
                        .orElseThrow(() -> new AiException(HttpStatus.CONFLICT, "PULL_REQUEST_VIA_RUNNER"));
                url = github.createPullRequest(account, repo.getRepositoryOwner(), repo.getRepositoryName(), source, target,
                        req.title(), description, draft);
            }
        } else {
            if (run.getAdoConnectionId() == null) throw AiException.badRequest("RUN_HAS_NO_REPOSITORY");
            AdoConnection c = adoConnections.get(run.getTenantId(), run.getAdoConnectionId());
            String repository = run.getRepository();
            if (repository == null || repository.isBlank()) throw AiException.badRequest("RUN_REPOSITORY_REQUIRED");
            String target = blank(req.targetBranch()) != null ? req.targetBranch()
                    : run.getBaseBranch() != null ? run.getBaseBranch() : c.getDefaultTargetBranch();
            url = ado.createPullRequest(c, repository, source, target, req.title(), description, run.getAdoWorkItemId(), draft);
        }
        recordResult(run, url, null);
        log(run.getId(), run.getCurrentStep(), "INFO", "PULL_REQUEST", "Pull request aberto: " + url);
        return url;
    }

    @Transactional
    public AgentRun reportResult(AgentToken token, UUID runId, AiDtos.ResultRequest req) {
        AgentRun run = activeForRunner(token, runId);
        if (blank(req.agentSessionId()) != null) run.setAgentSessionId(req.agentSessionId());
        recordResult(run, blank(req.pullRequestUrl()), blank(req.summary()));
        if (blank(req.pullRequestUrl()) != null) log(run.getId(), run.getCurrentStep(), "INFO", "PULL_REQUEST", "Pull request: " + req.pullRequestUrl());
        return run;
    }

    private void recordResult(AgentRun run, String prUrl, String summary) {
        if (prUrl != null) run.setPullRequestUrl(prUrl);
        if (summary != null) run.setResultSummary(summary);
        runs.save(run);
        if (prUrl != null && run.getTicketId() != null) {
            tickets.findByIdAndTenantId(run.getTicketId(), run.getTenantId()).ifPresent(t -> {
                t.setGithubPullRequestUrl(prUrl);
                if (run.getBranchName() != null) t.setSourceBranch(run.getBranchName());
                tickets.save(t);
            });
        }
    }

    @Transactional
    public AgentRun complete(AgentToken token, UUID runId, AiDtos.CompleteRequest req) {
        AgentRun run = forRunner(token, runId);
        if (run.getStatus().isTerminal()) return run;
        if (blank(req.pullRequestUrl()) != null) recordResult(run, req.pullRequestUrl(), null);
        AgentRun.Status status = AgentRun.Status.valueOf(req.status());
        finish(run, status, blank(req.summary()), blank(req.error()));
        log(run.getId(), null, status == AgentRun.Status.SUCCEEDED ? "INFO" : "ERROR", "STATUS",
                status == AgentRun.Status.SUCCEEDED ? "🏁 Workflow concluído." : "Workflow falhou: " + (req.error() == null ? "erro desconhecido" : req.error()));
        if (status == AgentRun.Status.SUCCEEDED) {
            notifier.notify(run, "IA concluiu a tarefa", run.getPullRequestUrl() != null ? "Pull request: " + run.getPullRequestUrl() : run.getTitle());
        } else {
            notifier.notify(run, "A IA parou com erro", req.error() == null ? "Erro desconhecido. Abra o run para ver o que aconteceu." : req.error());
        }
        return run;
    }

    AgentRun activeForRunner(AgentToken token, UUID runId) {
        AgentRun run = forRunner(token, runId);
        if (run.getStatus().isTerminal()) throw new AiException(HttpStatus.CONFLICT, "RUN_" + run.getStatus().name());
        return run;
    }

    private void finish(AgentRun run, AgentRun.Status status, String summary, String error) {
        run.setStatus(status);
        run.setFinishedAt(OffsetDateTime.now());
        if (summary != null) run.setResultSummary(summary);
        if (error != null) run.setErrorMessage(truncate(error, 2000));
        runs.save(run);
    }

    /** Fails runs whose runner stopped sending heartbeats (machine slept, process killed...). */
    @Scheduled(fixedDelayString = "${ai.runner.reaper-interval-ms:60000}")
    @Transactional
    public void reapStaleRuns() {
        for (AgentRun run : runs.findStale(OffsetDateTime.now().minusMinutes(staleMinutes))) {
            finish(run, AgentRun.Status.FAILED, null, "Runner parou de responder (sem heartbeat por " + staleMinutes + " min)");
            log(run.getId(), null, "ERROR", "STATUS", "Runner sem heartbeat; run marcado como falho. Use \"Tentar novamente\".");
            notifier.notify(run, "A IA parou com erro", "O runner parou de responder (sem heartbeat por " + staleMinutes + " min).");
        }
    }

    // ── Views / payloads ──────────────────────────────────────────────────────

    public AiDtos.RunView view(AgentRun run) {
        List<String> names = stepNames(run);
        return new AiDtos.RunView(run.getId(), run.getWorkflowName(), run.getWorkflowId(), run.getSource(), run.getTicketId(),
                run.getAdoConnectionId(), run.getAdoWorkItemId(), run.getItemKey(), run.getTitle(), run.getRepository(),
                run.getBaseBranch(), run.getBranchName(), run.getStatus(), run.getCurrentStep(), names.size(), names,
                run.getRunnerHost(), run.getHeartbeatAt(), run.getPullRequestUrl(), run.getResultSummary(), run.getErrorMessage(),
                run.getCreatedAt(), run.getFinishedAt(), sourceUrl(run), run.getRepositoryId(), run.getRetryOfRunId(), run.getResumeFromStep(),
                run.getTargetRunnerId(), run.getTargetRunnerId() == null ? null : runnerRepo.findById(run.getTargetRunnerId()).map(AgentRunner::getName).orElse(null),
                run.isAllowFallback());
    }

    /** Everything the runner needs to execute the run. */
    public ObjectNode runnerPayload(AgentRun run, AgentToken token) {
        ObjectNode node = mapper.valueToTree(view(run));
        node.put("taskContext", run.getTaskContext());
        node.put("extraInstructions", run.getExtraInstructions());
        node.put("runUrl", runUrl(run));
        // A SisFlow card mirrored from Azure DevOps: the runner needs the work item id for {id}, {workItemId} and AB# links.
        if (run.getAdoWorkItemId() == null && run.getTicketId() != null)
            tickets.findByIdAndTenantId(run.getTicketId(), run.getTenantId()).filter(AdoItemService::isLinked)
                    .ifPresent(t -> node.put("azureWorkItemId", Long.parseLong(t.getExternalId())));
        node.put("workspaceKey", run.getWorkspaceKey() != null ? run.getWorkspaceKey() : run.getId().toString());
        node.put("resumeFromStep", run.getResumeFromStep());
        node.put("continueWorkspace", run.isContinueWorkspace());
        if ((run.getResumeFromStep() > 0 || run.isContinueWorkspace()) && run.getAgentSessionId() != null) node.put("agentSessionId", run.getAgentSessionId());
        JsonNode workflow = workflowService.readTree(run.getWorkflowSnapshot());
        node.set("workflow", workflow);
        if (run.getRepositoryId() != null) {
            repositories.find(run.getTenantId(), run.getRepositoryId()).ifPresent(repo -> {
                ObjectNode r = node.putObject("repositoryInfo");
                r.put("id", repo.getId().toString());
                r.put("provider", repo.getProvider().name());
                r.put("host", repo.getHost());
                r.put("owner", repo.getRepositoryOwner());
                r.put("name", repo.getRepositoryName());
                r.put("slug", repo.getSlug());
                r.put("cloneUrl", repo.getCloneUrl());
                r.put("webUrl", repo.getWebUrl());
                r.put("defaultBranch", repo.getDefaultBranch());
                r.put("pullRequestVia", repositories.pullRequestVia(repo, run.getTenantId(), run.getStartedBy()));
                // Token saved in SisFlow (Git accounts) of the runner token's owner: the runner logs gh and git in with it,
                // so the machine needs no gh login. Never another user's secret.
                gitCredential(run, token).ifPresent(c -> node.putObject("gitCredential").put("host", c.get("host")).put("token", c.get("token")));
                // GitHub MCP for the agent: only with the claiming user's own stored token (never another user's secret).
                boolean wantsMcp = workflow != null && workflow.path("githubMcp").asBoolean(false);
                if (wantsMcp && token != null && repo.getProvider() != io.snortexware.sisflow.entities.ScmIntegration.Provider.AZURE_REPOS) {
                    runnerAccounts.forRun(run, token, repo.getHost()).filter(GitAccountService::serverUsable)
                            .ifPresent(a -> node.putObject("githubMcp").put("host", a.getHost()).put("token", gitAccounts.decryptToken(a)));
                }
            });
        }
        if (run.getAdoConnectionId() != null) {
            adoConnections.list(run.getTenantId()).stream().filter(c -> c.getId().equals(run.getAdoConnectionId())).findFirst()
                    .ifPresent(c -> {
                        ObjectNode a = node.putObject("ado");
                        a.put("organizationUrl", c.getOrganizationUrl());
                        a.put("project", c.getProjectName());
                        a.put("repository", run.getRepository());
                        a.put("canOpenPullRequest", run.getRepository() != null);
                    });
        }
        return node;
    }

    /** host + token of the runner token owner's Git account for the run's repository (never another user's secret). */
    public Optional<Map<String, String>> gitCredential(AgentRun run, AgentToken token) {
        if (token == null || run.getRepositoryId() == null) return Optional.empty();
        return repositories.find(run.getTenantId(), run.getRepositoryId())
                .filter(repo -> repo.getProvider() != io.snortexware.sisflow.entities.ScmIntegration.Provider.AZURE_REPOS)
                .flatMap(repo -> runnerAccounts.forRun(run, token, repo.getHost()))
                .filter(GitAccountService::serverUsable)
                .map(a -> Map.of("host", a.getHost(), "token", gitAccounts.decryptToken(a)));
    }

    List<String> stepNames(AgentRun run) {
        JsonNode snapshot = workflowService.readTree(run.getWorkflowSnapshot());
        List<String> names = new ArrayList<>();
        if (snapshot != null) for (JsonNode s : snapshot.path("steps")) names.add(s.path("name").asText(s.path("type").asText()));
        return names;
    }

    private String runUrl(AgentRun run) { return appBaseUrl + "/app/ai/runs/" + run.getId(); }

    private String sourceUrl(AgentRun run) {
        if (run.getSource() == AgentRun.Source.SISFLOW) return appBaseUrl + "/app/tickets/" + run.getTicketId();
        if (run.getSource() == AgentRun.Source.PROJECT) return null;
        if (run.getAdoConnectionId() == null) return null;
        return adoConnections.list(run.getTenantId()).stream().filter(c -> c.getId().equals(run.getAdoConnectionId())).findFirst()
                .map(c -> c.getOrganizationUrl() + "/" + AdoClient.enc(c.getProjectName()) + "/_workitems/edit/" + run.getAdoWorkItemId())
                .orElse(null);
    }

    void log(UUID runId, Integer step, String level, String kind, String message) {
        events.save(AgentRunEvent.builder().runId(runId).stepIndex(step).level(level).kind(kind).message(truncate(message, 8000)).build());
    }

    private static void section(StringBuilder sb, String title, String body) {
        if (body == null || body.isBlank()) return;
        sb.append("\n## ").append(title).append("\n\n").append(body.trim()).append("\n");
    }

    static String branchName(String pattern, String key, String title) {
        String keySlug = key.toLowerCase(Locale.ROOT).replace("ab#", "ab").replaceAll("[^a-z0-9]+", "-").replaceAll("(^-|-$)", "");
        String slug = Normalizer.normalize(title == null ? "" : title, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("(^-|-$)", "");
        if (slug.length() > 40) slug = slug.substring(0, 40).replaceAll("-$", "");
        String id = key.replaceAll("[^0-9]", "");
        String branch = pattern.replace("{key}", keySlug).replace("{slug}", slug.isBlank() ? "task" : slug).replace("{id}", id)
                .replaceAll("[^A-Za-z0-9._/-]", "-").replaceAll("/{2,}", "/").replaceAll("-{2,}", "-").replaceAll("[-/.]+$", "");
        return truncate(branch, 200);
    }

    private static String blank(String v) { return v == null || v.isBlank() ? null : v; }

    private static String truncate(String v, int max) { return v == null || v.length() <= max ? v : v.substring(0, max); }
}
