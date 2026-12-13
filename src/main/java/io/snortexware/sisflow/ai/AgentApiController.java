package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.node.ObjectNode;
import io.snortexware.sisflow.security.AgentTokenAuthFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Runner/MCP API. Authenticated exclusively with agent tokens (see AgentTokenAuthFilter).
 * A runner can only see runs it claimed; claiming is limited to the token owner's runs unless the token is tenant-wide.
 */
@RestController
@RequestMapping("/agent/v1")
public class AgentApiController {
    private final AgentRunService runs;
    private final AdoConnectionService adoConnections;
    private final AgentWorkflowService workflows;
    private final RepositoryService repositories;
    private final RunnerCommandService commands;
    private final io.snortexware.sisflow.repositories.CustomerRepository customers;
    private final RemoteWorkspaceService workspace;
    private final RunInsightsService insights;
    private final io.snortexware.sisflow.services.AuthorizationService authorization;

    public AgentApiController(AgentRunService runs, AdoConnectionService adoConnections, AgentWorkflowService workflows,
                              RepositoryService repositories, RunnerCommandService commands,
                              io.snortexware.sisflow.repositories.CustomerRepository customers, RemoteWorkspaceService workspace,
                              RunInsightsService insights, io.snortexware.sisflow.services.AuthorizationService authorization) {
        this.authorization = authorization;
        this.workspace = workspace;
        this.insights = insights;
        this.runs = runs;
        this.adoConnections = adoConnections;
        this.workflows = workflows;
        this.repositories = repositories;
        this.commands = commands;
        this.customers = customers;
    }

    private static AgentToken token(HttpServletRequest request) {
        Object token = request.getAttribute(AgentTokenAuthFilter.TOKEN_ATTRIBUTE);
        if (!(token instanceof AgentToken t)) throw AiException.forbidden();
        return t;
    }

    @GetMapping("/me")
    public Map<String, Object> me(HttpServletRequest request) {
        AgentToken t = token(request);
        Map<String, Object> me = new java.util.LinkedHashMap<>();
        me.put("userId", t.getUserId());
        me.put("tokenName", t.getName());
        me.put("tenantWide", t.isTenantWide());
        me.put("customerId", t.getCustomerId());
        me.put("customerName", t.getCustomerId() == null ? null
                : customers.findByIdAndTenant_Id(t.getCustomerId(), t.getTenantId()).map(c -> c.getName()).orElse(null));
        return me;
    }

    /** Long-poll friendly: returns 204 when there is nothing to do. */
    @PostMapping("/runs/claim")
    public ResponseEntity<ObjectNode> claim(HttpServletRequest request, @Valid @RequestBody(required = false) AiDtos.ClaimRequest req) {
        String host = req != null && req.host() != null ? req.host() : request.getHeader("X-Sisflow-Runner");
        AgentToken t = token(request);
        return runs.claim(t, host).map(r -> ResponseEntity.ok(runs.runnerPayload(r, t)))
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    /** Runs started by the token owner (for the MCP "what is going on" tools). */
    @GetMapping("/runs")
    public List<AiDtos.RunView> myRuns(HttpServletRequest request, @RequestParam(defaultValue = "20") int limit) {
        AgentToken t = token(request);
        return runs.list(t.getTenantId(), null, 200).stream().filter(r -> r.getStartedBy().equals(t.getUserId()))
                .limit(Math.min(Math.max(limit, 1), 100)).map(runs::view).toList();
    }

    /** Lets Claude Code (via MCP) "play" a card from the terminal. */
    @PostMapping("/runs")
    public ResponseEntity<AiDtos.RunView> start(HttpServletRequest request, @Valid @RequestBody AiDtos.StartRunRequest req) {
        AgentToken t = token(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(runs.view(runs.start(t.getTenantId(), t.getUserId(), req, t.getCustomerId())));
    }

    @GetMapping("/workflows")
    public List<Map<String, Object>> workflows(HttpServletRequest request) {
        AgentToken t = token(request);
        return workflows.list(t.getTenantId(), t.getUserId()).stream()
                .map(w -> Map.<String, Object>of("id", w.getId(), "name", w.getName(), "isDefault", w.isDefault(),
                        "description", w.getDescription() == null ? "" : w.getDescription()))
                .toList();
    }

    /** The whole workflow (steps, prompts, options), to review or edit it from Claude Code. */
    @GetMapping("/workflows/{id}")
    public AiDtos.WorkflowView workflow(HttpServletRequest request, @PathVariable UUID id) {
        return workflows.view(workflows.get(token(request).getTenantId(), id));
    }

    @PostMapping("/workflows")
    public ResponseEntity<AiDtos.WorkflowView> createWorkflow(HttpServletRequest request, @Valid @RequestBody AiDtos.SaveWorkflowRequest req) {
        AgentToken t = workflowEditor(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(workflows.view(workflows.save(t.getTenantId(), t.getUserId(), null, req)));
    }

    @PutMapping("/workflows/{id}")
    public AiDtos.WorkflowView updateWorkflow(HttpServletRequest request, @PathVariable UUID id, @Valid @RequestBody AiDtos.SaveWorkflowRequest req) {
        AgentToken t = workflowEditor(request);
        return workflows.view(workflows.save(t.getTenantId(), t.getUserId(), id, req));
    }

    /** Same policy as the browser API (EndpointPolicyFilter): only a moderator or above changes workflows. */
    private AgentToken workflowEditor(HttpServletRequest request) {
        AgentToken t = token(request);
        if (!authorization.isModeratorOrAbove(t.getUserId())) throw AiException.forbidden();
        return t;
    }

    @GetMapping("/ado/connections")
    public List<Map<String, Object>> adoConnections(HttpServletRequest request) {
        AgentToken t = token(request);
        return adoConnections.list(t.getTenantId()).stream()
                .map(c -> Map.<String, Object>of("id", c.getId(), "name", c.getName(), "project", c.getProjectName(),
                        "organizationUrl", c.getOrganizationUrl()))
                .toList();
    }

    @GetMapping("/ado/connections/{id}/work-items")
    public List<AdoClient.WorkItem> adoWorkItems(HttpServletRequest request, @PathVariable UUID id, @RequestParam(defaultValue = "30") int top) {
        AgentToken t = token(request);
        return adoConnections.workItems(adoConnections.get(t.getTenantId(), id), null, top);
    }

    @GetMapping("/runs/{id}")
    public ObjectNode run(HttpServletRequest request, @PathVariable UUID id) {
        AgentToken t = token(request);
        return runs.runnerPayload(runs.forRunner(t, id), t);
    }

    // ── Repositories found by the runner ─────────────────────────────────────

    /** Links the local clones a runner found; repositories without a project become projects of the token's customer. */
    @PostMapping("/repos/scan")
    public List<AiDtos.ScanResult> scan(HttpServletRequest request, @Valid @RequestBody AiDtos.ScanRequest req) {
        return repositories.scan(token(request), req.repos());
    }

    /** Repositories of the token's tenant (slug, clone URL, default branch) so the runner can map/clone them. */
    @GetMapping("/repos")
    public List<AiDtos.RepositoryView> repos(HttpServletRequest request) {
        AgentToken t = token(request);
        return repositories.list(t.getTenantId(), t.getUserId()).stream()
                .filter(r -> t.getCustomerId() == null || r.customerId() == null || t.getCustomerId().equals(r.customerId())).toList();
    }

    // ── Runner commands (GitHub Enterprise behind a VPN) ─────────────────────

    /** hosts = Git hosts this runner's gh is logged in to. 204 when there is nothing to do. */
    @PostMapping("/commands/claim")
    public ResponseEntity<Map<String, Object>> claimCommand(HttpServletRequest request, @Valid @RequestBody(required = false) AiDtos.CommandClaimRequest req) {
        AgentToken t = token(request);
        String runner = request.getHeader("X-Sisflow-Runner");
        workspace.touch(t, runner);
        return commands.claim(t, req == null ? List.of() : req.hosts(), runner)
                .map(c -> {
                    Map<String, Object> body = new java.util.LinkedHashMap<>();
                    body.put("id", c.getId());
                    body.put("type", c.getType().name());
                    body.put("host", c.getHost());
                    body.put("payload", commands.payload(c));
                    if ((c.getType() == RunnerCommand.Type.WS_COMMIT || c.getType() == RunnerCommand.Type.PR_CHECKS) && c.getRunId() != null) {
                        // Push with the token saved in SisFlow (not persisted in the command).
                        runs.gitCredential(runs.get(t.getTenantId(), c.getRunId()), t).ifPresent(cred -> body.put("gitCredential", cred));
                    }
                    return ResponseEntity.ok(body);
                })
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    /** The runner reports itself (name, OS, RustDesk ID, gh hosts) on start and every minute. */
    @PostMapping("/runner/hello")
    public Map<String, Object> hello(HttpServletRequest request, @Valid @RequestBody AiDtos.RunnerHelloRequest req) {
        AgentRunner r = workspace.hello(token(request), req);
        return Map.of("id", r.getId(), "remoteAccess", workspace.remoteAccess(r.getTenantId()), "maxRuns", Math.max(1, r.getMaxRuns()));
    }

    /** Diff of the run's branch against its base (files + patch), shown in the app even after the worktree is gone. */
    @PostMapping("/runs/{id}/diff")
    public ResponseEntity<Void> diff(HttpServletRequest request, @PathVariable UUID id, @RequestBody com.fasterxml.jackson.databind.JsonNode body) {
        workspace.saveDiff(token(request), id, body);
        return ResponseEntity.noContent().build();
    }

    /** The token owner's machines in their order of preference (first = default), for choosing one in Play. */
    @GetMapping("/runners")
    public List<Map<String, Object>> runners(HttpServletRequest request) {
        AgentToken t = token(request);
        return workspace.list(t.getTenantId(), t.getUserId()).stream().filter(v -> v.position() != null)
                .sorted(java.util.Comparator.comparing(AiDtos.RunnerView::position))
                .map(v -> Map.<String, Object>of("id", v.id(), "name", v.name(), "online", v.online(), "busyRuns", v.busyRuns(),
                        "maxRuns", v.maxRuns(), "default", v.position() == 0, "shared", v.shared())).toList();
    }

    @GetMapping("/remote-access")
    public AiDtos.RemoteAccessView remoteAccess(HttpServletRequest request) {
        return workspace.remoteAccess(token(request).getTenantId());
    }

    @PostMapping("/commands/{id}/result")
    public ResponseEntity<Void> commandResult(HttpServletRequest request, @PathVariable UUID id, @Valid @RequestBody AiDtos.CommandResultRequest req) {
        commands.complete(token(request), id, req.ok(), req.result(), req.error());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/runs/{id}/heartbeat")
    public Map<String, Object> heartbeat(HttpServletRequest request, @PathVariable UUID id) {
        AgentRun run = runs.heartbeat(token(request), id);
        return Map.of("status", run.getStatus().name(), "approved", run.getApprovedBy() != null && run.getStatus() == AgentRun.Status.RUNNING);
    }

    @PostMapping("/runs/{id}/events")
    public ResponseEntity<Void> events(HttpServletRequest request, @PathVariable UUID id, @Valid @RequestBody AiDtos.EventsRequest req) {
        runs.appendEvents(token(request), id, req.events());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/runs/{id}/steps/{index}")
    public Map<String, Object> step(HttpServletRequest request, @PathVariable UUID id, @PathVariable int index,
                                    @Valid @RequestBody AiDtos.StepUpdateRequest req) {
        AgentRun run = runs.updateStep(token(request), id, index, req);
        return Map.of("status", run.getStatus().name());
    }

    @PostMapping("/runs/{id}/approval")
    public Map<String, Object> approval(HttpServletRequest request, @PathVariable UUID id, @Valid @RequestBody(required = false) AiDtos.ApprovalRequest req) {
        AgentRun run = runs.requestApproval(token(request), id, req == null ? null : req.message());
        return Map.of("status", run.getStatus().name());
    }

    @PostMapping("/runs/{id}/comment")
    public ResponseEntity<Void> comment(HttpServletRequest request, @PathVariable UUID id, @Valid @RequestBody AiDtos.CommentRequest req) {
        runs.comment(token(request), id, req.markdown());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/runs/{id}/state")
    public Map<String, Object> state(HttpServletRequest request, @PathVariable UUID id, @Valid @RequestBody AiDtos.StateRequest req) {
        String applied = runs.setState(token(request), id, req.state());
        return applied == null ? Map.of("applied", false) : Map.of("applied", true, "state", applied);
    }

    @PostMapping("/runs/{id}/pull-request")
    public Map<String, Object> pullRequest(HttpServletRequest request, @PathVariable UUID id, @Valid @RequestBody AiDtos.PullRequestRequest req) {
        return Map.of("url", runs.openPullRequest(token(request), id, req));
    }

    @PostMapping("/runs/{id}/result")
    public ResponseEntity<Void> result(HttpServletRequest request, @PathVariable UUID id, @Valid @RequestBody AiDtos.ResultRequest req) {
        runs.reportResult(token(request), id, req);
        return ResponseEntity.noContent().build();
    }

    /** Pipeline of the run's pull request, read on the runner. Accepted after the run ended too (refresh from the card). */
    @PostMapping("/runs/{id}/pr-checks")
    public Map<String, Object> prChecks(HttpServletRequest request, @PathVariable UUID id, @RequestBody com.fasterxml.jackson.databind.JsonNode body) {
        return Map.of("status", insights.savePrChecks(token(request), id, body));
    }

    /** Details of another card (parent, related, any key) for the agent working on this run. */
    @GetMapping("/runs/{id}/work-items")
    public AiDtos.WorkItemContext workItem(HttpServletRequest request, @PathVariable UUID id, @RequestParam @jakarta.validation.constraints.Size(max = 60) String ref) {
        return insights.workItem(token(request), id, ref);
    }

    /** The agent asks the person who started the run; it then polls the question until it is answered. */
    @PostMapping("/runs/{id}/questions")
    public ResponseEntity<AiDtos.QuestionView> ask(HttpServletRequest request, @PathVariable UUID id, @Valid @RequestBody AiDtos.AskRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(AiDtos.QuestionView.of(insights.ask(token(request), id, req.question())));
    }

    @GetMapping("/runs/{id}/questions/{questionId}")
    public AiDtos.QuestionView question(HttpServletRequest request, @PathVariable UUID id, @PathVariable UUID questionId) {
        return AiDtos.QuestionView.of(insights.questionForRunner(token(request), id, questionId));
    }

    @PostMapping("/runs/{id}/complete")
    public Map<String, Object> complete(HttpServletRequest request, @PathVariable UUID id, @Valid @RequestBody AiDtos.CompleteRequest req) {
        return Map.of("status", runs.complete(token(request), id, req).getStatus().name());
    }
}
