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
            c.setError("Nenhum runner online com acesso a " + c.getHost() + ". Rode 'sisflow-agent monitor' numa máquina com 'gh auth login --hostname "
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

    @Transactional
    public Optional<RunnerCommand> claim(AgentToken token, Collection<String> hosts) {
        if (hosts == null || hosts.isEmpty()) return Optional.empty();
        List<String> normalized = hosts.stream().filter(Objects::nonNull).map(h -> h.trim().toLowerCase(Locale.ROOT)).filter(h -> !h.isEmpty()).toList();
        if (normalized.isEmpty()) return Optional.empty();
        List<RunnerCommand> next = commands.findClaimable(token.getTenantId(), token.getUserId(), token.isTenantWide(), normalized,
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
