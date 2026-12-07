package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.*;

/** Queue of work for runners (GitHub Enterprise behind a VPN). A command waits at most PENDING_SECONDS for a runner. */
@Service
public class RunnerCommandService {
    static final int PENDING_SECONDS = 45;
    static final int CLAIMED_SECONDS = 120;

    private final RunnerCommandRepository commands;
    private final ObjectMapper mapper;

    public RunnerCommandService(RunnerCommandRepository commands, ObjectMapper mapper) {
        this.commands = commands;
        this.mapper = mapper;
    }

    @Transactional
    public RunnerCommand enqueue(UUID tenantId, UUID userId, UUID customerId, RunnerCommand.Type type, String host, Map<String, Object> payload) {
        return commands.save(RunnerCommand.builder().tenantId(tenantId).userId(userId).customerId(customerId).type(type)
                .host(host.toLowerCase(Locale.ROOT)).payload(write(payload)).status(RunnerCommand.Status.PENDING).build());
    }

    /** Current state for the requesting user; expires commands no runner picked up (or finished) in time. */
    @Transactional
    public RunnerCommand get(UUID tenantId, UUID userId, UUID id) {
        RunnerCommand c = commands.findByIdAndTenantId(id, tenantId).orElseThrow(() -> AiException.notFound("RUNNER_COMMAND"));
        if (!c.getUserId().equals(userId)) throw AiException.notFound("RUNNER_COMMAND");
        OffsetDateTime now = OffsetDateTime.now();
        if (c.getStatus() == RunnerCommand.Status.PENDING && c.getCreatedAt().isBefore(now.minusSeconds(PENDING_SECONDS))) {
            c.setStatus(RunnerCommand.Status.EXPIRED);
            if (c.getType() == RunnerCommand.Type.SCREEN) c.setError("A máquina " + (c.getTargetRunner() == null ? "" : c.getTargetRunner() + " ")
                    + "não respondeu: o 'sisflow-agent monitor' precisa estar rodando nela (versão 0.3.0 ou mais nova).");
            else if (c.getType().workspace() || c.getType() == RunnerCommand.Type.PR_CHECKS) c.setError("A máquina que executou este run (" + (c.getTargetRunner() == null ? "runner" : c.getTargetRunner())
                    + ") está offline. Inicie 'sisflow-agent monitor' nela"
                    + (c.getType().workspace() ? ", ou veja o último diff salvo em Alterações." : "."));
            else c.setError("Nenhum runner online com acesso a " + c.getHost() + ". Rode 'sisflow-agent monitor' numa máquina com 'gh auth login --hostname "
                    + c.getHost() + "' (e VPN, se for o caso).");
            c.setFinishedAt(now);
            commands.save(c);
        } else if (c.getStatus() == RunnerCommand.Status.CLAIMED && c.getClaimedAt().isBefore(now.minusSeconds(CLAIMED_SECONDS))) {
            c.setStatus(RunnerCommand.Status.EXPIRED);
            c.setError("O runner não respondeu a tempo.");
            c.setFinishedAt(now);
            commands.save(c);
        }
        return c;
    }

    /** A command for the runner that holds a run's worktree (the token and machine that executed the run). */
    @Transactional
    public RunnerCommand enqueueForRun(AgentRun run, UUID userId, RunnerCommand.Type type, Map<String, Object> payload) {
        if (run.getClaimedByTokenId() == null) throw AiException.conflict("RUN_NOT_ON_A_RUNNER");
        return commands.save(RunnerCommand.builder().tenantId(run.getTenantId()).userId(userId).customerId(run.getCustomerId()).type(type)
                .host("workspace").targetTokenId(run.getClaimedByTokenId()).targetRunner(runnerName(run.getRunnerHost()))
                .runId(run.getId()).payload(write(payload)).status(RunnerCommand.Status.PENDING).build());
    }

    /** A command for one machine (not tied to a run), e.g. a screen session. */
    public RunnerCommand enqueueForRunner(AgentRunner runner, UUID userId, RunnerCommand.Type type, Map<String, Object> payload) {
        return commands.save(RunnerCommand.builder().tenantId(runner.getTenantId()).userId(userId).type(type)
                .host("runner").targetTokenId(runner.getTokenId()).targetRunner(runner.getName().trim().toLowerCase(Locale.ROOT))
                .payload(write(payload)).status(RunnerCommand.Status.PENDING).build());
    }

    /** runner_host is "name" (or "name (extra)" in old runners): the part the runner sends back when claiming. */
    static String runnerName(String runnerHost) {
        if (runnerHost == null || runnerHost.isBlank()) return null;
        return runnerHost.trim().toLowerCase(Locale.ROOT);
    }

    @Transactional
    public Optional<RunnerCommand> claim(AgentToken token, Collection<String> hosts, String runner) {
        List<String> normalized = hosts == null ? List.of() : hosts.stream().filter(Objects::nonNull)
                .map(h -> h.trim().toLowerCase(Locale.ROOT)).filter(h -> !h.isEmpty()).toList();
        if (normalized.isEmpty()) normalized = List.of("-"); // "in ()" is not valid SQL; "-" matches no host
        String runnerName = runner == null || runner.isBlank() ? "" : runner.trim().toLowerCase(Locale.ROOT);
        List<RunnerCommand> next = commands.findClaimable(token.getTenantId(), token.getId(), runnerName, token.getUserId(), token.isTenantWide(), normalized,
                token.getCustomerId() == null ? AgentRunService.NO_CUSTOMER : token.getCustomerId(), token.getCustomerId() == null,
                OffsetDateTime.now().minusSeconds(PENDING_SECONDS), PageRequest.of(0, 1));
        if (next.isEmpty()) return Optional.empty();
        RunnerCommand c = next.get(0);
        c.setStatus(RunnerCommand.Status.CLAIMED);
        c.setClaimedByTokenId(token.getId());
        c.setClaimedAt(OffsetDateTime.now());
        return Optional.of(commands.save(c));
    }

    @Transactional
    public RunnerCommand complete(AgentToken token, UUID id, boolean ok, JsonNode result, String error) {
        RunnerCommand c = commands.findByIdAndTenantId(id, token.getTenantId()).orElseThrow(() -> AiException.notFound("RUNNER_COMMAND"));
        if (!token.getId().equals(c.getClaimedByTokenId())) throw AiException.notFound("RUNNER_COMMAND");
        if (c.getStatus() != RunnerCommand.Status.CLAIMED) throw new AiException(HttpStatus.CONFLICT, "RUNNER_COMMAND_" + c.getStatus());
        c.setStatus(ok ? RunnerCommand.Status.DONE : RunnerCommand.Status.FAILED);
        String json = result == null ? null : result.toString();
        if (json != null && json.length() > 2_000_000) { c.setStatus(RunnerCommand.Status.FAILED); c.setError("RESULT_TOO_LARGE"); }
        else c.setResult(json);
        if (!ok) c.setError(error == null ? "Falha no runner" : error.substring(0, Math.min(2000, error.length())));
        c.setFinishedAt(OffsetDateTime.now());
        return commands.save(c);
    }

    public JsonNode payload(RunnerCommand c) { return read(c.getPayload()); }

    public JsonNode result(RunnerCommand c) { return read(c.getResult()); }

    private JsonNode read(String json) {
        if (json == null) return null;
        try { return mapper.readTree(json); } catch (Exception e) { return null; }
    }

    private String write(Object v) {
        try { return mapper.writeValueAsString(v); } catch (Exception e) { throw new IllegalStateException(e); }
    }
}
