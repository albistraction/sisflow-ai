package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.JsonNode;
import io.snortexware.sisflow.security.TenantContext;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/** App side of the remote workspace: machines (RustDesk), a run's files/diff served by its runner, follow-ups. */
@RestController
@RequestMapping("/ai")
public class RemoteWorkspaceController {
    private final TenantContext tenant;
    private final RemoteWorkspaceService workspace;
    private final AgentRunService runs;
    private final RunnerGitAccountService runnerAccounts;

    public RemoteWorkspaceController(TenantContext tenant, RemoteWorkspaceService workspace, AgentRunService runs,
                                     RunnerGitAccountService runnerAccounts) {
        this.runnerAccounts = runnerAccounts;
        this.tenant = tenant;
        this.workspace = workspace;
        this.runs = runs;
    }

    private UUID tenantId() { return tenant.getCurrentTenant(); }
    private UUID userId() { return tenant.getCurrentUser(); }

    @GetMapping("/runners")
    public List<AiDtos.RunnerView> runners() { return workspace.list(tenantId(), userId()); }

    /** Which of the caller's Git accounts one of their machines uses (one per host). */
    @PutMapping("/runners/{id}/git-accounts")
    public Map<String, UUID> setRunnerGitAccounts(@PathVariable UUID id, @jakarta.validation.Valid @RequestBody AiDtos.RunnerGitAccountsRequest req) {
        return runnerAccounts.set(tenantId(), userId(), id, req.accountIds());
    }

    @PutMapping("/runners/{id}/max-runs")
    public List<AiDtos.RunnerView> setMaxRuns(@PathVariable UUID id, @Valid @RequestBody AiDtos.RunnerLimitRequest req) {
        return workspace.setMaxRuns(tenantId(), userId(), id, req.maxRuns());
    }

    @GetMapping("/runners/project-defaults")
    public List<AiDtos.RunnerProjectDefaultView> projectDefaults() { return workspace.projectDefaults(tenantId(), userId()); }

    /** The caller's default machine for a project; runnerId null removes it. */
    @PutMapping("/runners/project-defaults/{projectId}")
    public List<AiDtos.RunnerProjectDefaultView> setProjectDefault(@PathVariable UUID projectId, @RequestBody AiDtos.RunnerProjectDefaultRequest req) {
        return workspace.setProjectDefault(tenantId(), userId(), projectId, req.runnerId());
    }

    @PutMapping("/runners/order")
    public List<AiDtos.RunnerView> setOrder(@Valid @RequestBody AiDtos.RunnerOrderRequest req) {
        return workspace.setOrder(tenantId(), userId(), req.runnerIds());
    }

    @GetMapping("/runs/{id}/runner")
    public ResponseEntity<AiDtos.RunnerView> runnerOf(@PathVariable UUID id) {
        return workspace.runnerOf(tenantId(), userId(), id).map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    @GetMapping("/remote-access")
    public AiDtos.RemoteAccessView remoteAccess() { return workspace.remoteAccess(tenantId()); }

    @PutMapping("/remote-access")
    public AiDtos.RemoteAccessView saveRemoteAccess(@Valid @RequestBody AiDtos.SaveRemoteAccessRequest req) {
        return workspace.saveRemoteAccess(tenantId(), userId(), req);
    }

    /** Starts a WebRTC screen session on a machine: poll /ai/workspace-commands/{id} for the runner's SDP answer. */
    @PostMapping("/runners/{id}/screen")
    public ResponseEntity<AiDtos.CommandView> screen(@PathVariable UUID id, @Valid @RequestBody AiDtos.ScreenRequest req) {
        RunnerCommand c = workspace.screen(tenantId(), userId(), id, req);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(new AiDtos.CommandView(c.getId(), c.getType().name(), c.getStatus().name(), null, null));
    }

    /** op = tree | file | diff | write | commit. Answered by the runner: poll /ai/workspace-commands/{id}. */
    @PostMapping("/runs/{id}/workspace/{op}")
    public ResponseEntity<AiDtos.CommandView> workspace(@PathVariable UUID id, @PathVariable String op,
                                                        @Valid @RequestBody(required = false) AiDtos.WorkspaceRequest req) {
        RunnerCommand.Type type = switch (op.toLowerCase(Locale.ROOT)) {
            case "tree" -> RunnerCommand.Type.WS_TREE;
            case "file" -> RunnerCommand.Type.WS_FILE;
            case "diff" -> RunnerCommand.Type.WS_DIFF;
            case "write" -> RunnerCommand.Type.WS_WRITE;
            case "commit" -> RunnerCommand.Type.WS_COMMIT;
            default -> throw AiException.badRequest("WORKSPACE_OP_INVALID");
        };
        RunnerCommand c = workspace.request(tenantId(), userId(), id, type, req);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(new AiDtos.CommandView(c.getId(), c.getType().name(), c.getStatus().name(), null, null));
    }

    @GetMapping("/workspace-commands/{id}")
    public AiDtos.CommandView command(@PathVariable UUID id) { return workspace.command(tenantId(), userId(), id); }

    /** Last diff the runner reported for the run (available even when the machine is offline). */
    @GetMapping("/runs/{id}/diff")
    public ResponseEntity<JsonNode> diff(@PathVariable UUID id) {
        JsonNode diff = workspace.diff(tenantId(), id);
        return diff == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(diff);
    }

    @PostMapping("/runs/{id}/followup")
    public ResponseEntity<AiDtos.RunView> followUp(@PathVariable UUID id, @Valid @RequestBody AiDtos.FollowUpRequest req) {
        AgentRun run = runs.followUp(tenantId(), userId(), id, req.instruction(), req.commitAndPush() == null || req.commitAndPush());
        return ResponseEntity.status(HttpStatus.CREATED).body(runs.view(run));
    }
}
