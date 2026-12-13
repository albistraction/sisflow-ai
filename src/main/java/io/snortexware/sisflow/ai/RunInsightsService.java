package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.snortexware.sisflow.repositories.UserProfileRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.*;

/**
 * What a run tells people besides its log: the pipeline of its pull request (read on the runner, which reaches the Git
 * host) and the questions the agent asks, answered in the app.
 */
@Service
public class RunInsightsService {
    static final Set<String> OVERALL = Set.of("SUCCESS", "FAILED", "RUNNING", "NONE");
    static final Set<String> STAGE = Set.of("SUCCESS", "FAILED", "RUNNING", "PENDING", "SKIPPED", "CANCELED");
    static final int MAX_PIPELINES = 30;
    static final int MAX_STAGES = 60;
    static final int MAX_QUESTIONS_PER_RUN = 20;

    private final AgentRunRepository runRepository;
    private final AgentRunService runs;
    private final AgentRunQuestionRepository questions;
    private final RunnerCommandService commands;
    private final RunNotifier notifier;
    private final UserProfileRepository users;
    private final ObjectMapper mapper;
    private final TaskContextService taskContext;

    public RunInsightsService(AgentRunRepository runRepository, AgentRunService runs, AgentRunQuestionRepository questions,
                              RunnerCommandService commands, RunNotifier notifier, UserProfileRepository users, ObjectMapper mapper,
                              TaskContextService taskContext) {
        this.taskContext = taskContext;
        this.runRepository = runRepository;
        this.runs = runs;
        this.questions = questions;
        this.commands = commands;
        this.notifier = notifier;
        this.users = users;
        this.mapper = mapper;
    }

    // ── Pull request pipeline ────────────────────────────────────────────────

    /** Stores the snapshot the runner read. Only the runner that executed the run may report it. Returns the overall status. */
    @Transactional
    public String savePrChecks(AgentToken token, UUID runId, JsonNode body) {
        AgentRun run = runs.forRunner(token, runId);
        ObjectNode snapshot = normalize(mapper, body);
        String status = snapshot.path("status").asText();
        String previous = run.getPrChecksStatus();
        run.setPrChecks(snapshot.toString());
        run.setPrChecksStatus(status);
        run.setPrChecksUpdatedAt(OffsetDateTime.now());
        runRepository.save(run);
        if (!status.equals(previous)) {
            if ("FAILED".equals(status)) {
                String failed = failedStages(snapshot);
                runs.log(run.getId(), run.getStatus().isTerminal() ? null : run.getCurrentStep(), "ERROR", "PR_CHECKS", "✖ Pipeline do PR falhou" + (failed.isEmpty() ? "." : ": " + failed));
                notifier.notify(run, "Pipeline do PR falhou", failed.isEmpty() ? run.getPullRequestUrl() : failed);
            } else if ("SUCCESS".equals(status)) {
                runs.log(run.getId(), run.getStatus().isTerminal() ? null : run.getCurrentStep(), "INFO", "PR_CHECKS", "✔ Pipeline do PR passou.");
                notifier.notify(run, "Pipeline do PR passou", run.getPullRequestUrl());
            }
        }
        return status;
    }

    public Optional<AiDtos.PrPipelineView> prPipeline(UUID tenantId, UUID runId) {
        return view(runs.get(tenantId, runId));
    }

    /** Latest pipeline per card (ticket or ADO work item), for the board. */
    public List<AiDtos.PrPipelineView> prPipelines(UUID tenantId) {
        Set<String> seen = new HashSet<>();
        List<AiDtos.PrPipelineView> out = new ArrayList<>();
        for (AgentRun run : runRepository.findByTenantIdAndPrChecksStatusIsNotNullOrderByCreatedAtDesc(tenantId, PageRequest.of(0, 300))) {
            if (run.getSource() == AgentRun.Source.PROJECT) continue; // no card on the board
            String key = run.getTicketId() != null ? "t:" + run.getTicketId() : "a:" + run.getAdoConnectionId() + ":" + run.getAdoWorkItemId();
            if (seen.add(key)) view(run).ifPresent(out::add);
        }
        return out;
    }

    /** Asks the runner that executed the run to read the pipeline again; the result arrives through savePrChecks. */
    @Transactional
    public RunnerCommand refreshPrChecks(UUID tenantId, UUID userId, UUID runId) {
        AgentRun run = runs.get(tenantId, runId);
        runs.requireOwnerOrModerator(run, userId);
        if (run.getPullRequestUrl() == null || run.getPullRequestUrl().isBlank()) throw AiException.badRequest("RUN_HAS_NO_PULL_REQUEST");
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("runId", run.getId().toString());
        payload.put("url", run.getPullRequestUrl());
        return commands.enqueueForRun(run, userId, RunnerCommand.Type.PR_CHECKS, payload);
    }

    private Optional<AiDtos.PrPipelineView> view(AgentRun run) {
        if (run.getPrChecks() == null) return Optional.empty();
        JsonNode snapshot;
        try { snapshot = mapper.readTree(run.getPrChecks()); } catch (Exception e) { return Optional.empty(); }
        return Optional.of(new AiDtos.PrPipelineView(run.getId(), run.getTicketId(), run.getAdoWorkItemId(), run.getItemKey(),
                run.getPullRequestUrl(), run.getPrChecksStatus(), run.getPrChecksUpdatedAt(), snapshot.path("pipelines")));
    }

    /**
     * Keeps only what the app shows, with bounded sizes: the runner's payload is untrusted input.
     * The overall status is recomputed from the stages instead of trusting the one sent.
     */
    static ObjectNode normalize(ObjectMapper mapper, JsonNode body) {
        if (body == null || !body.isObject()) throw AiException.badRequest("PR_CHECKS_INVALID");
        ObjectNode out = mapper.createObjectNode();
        ArrayNode pipelines = out.putArray("pipelines");
        boolean failed = false, running = false;
        for (JsonNode p : body.path("pipelines")) {
            if (pipelines.size() >= MAX_PIPELINES) break;
            ObjectNode pipeline = pipelines.addObject();
            pipeline.put("name", text(p.path("name"), 200, "Pipeline"));
            putUrl(pipeline, p.path("url"));
            ArrayNode stages = pipeline.putArray("stages");
            boolean pFailed = false, pRunning = false;
            for (JsonNode s : p.path("stages")) {
                if (stages.size() >= MAX_STAGES) break;
                String status = s.path("status").asText("").toUpperCase(Locale.ROOT);
                if (!STAGE.contains(status)) status = "PENDING";
                ObjectNode stage = stages.addObject();
                stage.put("name", text(s.path("name"), 200, "Stage"));
                stage.put("status", status);
                putUrl(stage, s.path("url"));
                if (s.path("durationSec").isNumber()) stage.put("durationSec", Math.max(0, Math.min(s.path("durationSec").asLong(), 7L * 24 * 3600)));
                pFailed |= status.equals("FAILED") || status.equals("CANCELED");
                pRunning |= status.equals("RUNNING") || status.equals("PENDING");
            }
            // A pipeline the runner could not break into stages still says how it ended.
            String own = p.path("status").asText("").toUpperCase(Locale.ROOT);
            if (stages.isEmpty() && OVERALL.contains(own)) { pFailed = own.equals("FAILED"); pRunning = own.equals("RUNNING"); }
            pipeline.put("status", pFailed ? "FAILED" : pRunning ? "RUNNING" : "SUCCESS");
            failed |= pFailed;
            running |= pRunning;
        }
        out.put("status", pipelines.isEmpty() ? "NONE" : failed ? "FAILED" : running ? "RUNNING" : "SUCCESS");
        out.put("provider", text(body.path("provider"), 30, "UNKNOWN"));
        return out;
    }

    private static String failedStages(JsonNode snapshot) {
        List<String> names = new ArrayList<>();
        for (JsonNode p : snapshot.path("pipelines"))
            for (JsonNode s : p.path("stages"))
                if ("FAILED".equals(s.path("status").asText()) && names.size() < 5) names.add(p.path("name").asText() + " › " + s.path("name").asText());
        return String.join(", ", names);
    }

    private static String text(JsonNode n, int max, String fallback) {
        String v = n == null || !n.isTextual() ? "" : n.asText().replaceAll("[\\p{Cntrl}]", " ").trim();
        if (v.isEmpty()) return fallback;
        return v.length() <= max ? v : v.substring(0, max);
    }

    /** Only https links leave the server (the app renders them as anchors). */
    private static void putUrl(ObjectNode target, JsonNode n) {
        if (n != null && n.isTextual() && n.asText().startsWith("https://") && n.asText().length() <= 1000 && !n.asText().matches(".*[\\s\"<>].*"))
            target.put("url", n.asText());
    }

    /** A card the agent looks up during its run (parent, related item, any key), within what the run's owner may see. */
    @Transactional(readOnly = true)
    public AiDtos.WorkItemContext workItem(AgentToken token, UUID runId, String ref) {
        AgentRun run = runs.forRunner(token, runId);
        return new AiDtos.WorkItemContext(ref, taskContext.lookup(run, ref));
    }

    // ── Questions ────────────────────────────────────────────────────────────

    /** The agent asks; the person who started the run is notified. Only the runner that holds the (active) run may ask. */
    @Transactional
    public AgentRunQuestion ask(AgentToken token, UUID runId, String question) {
        AgentRun run = runs.activeForRunner(token, runId);
        if (questions.countByRunId(run.getId()) >= MAX_QUESTIONS_PER_RUN) throw AiException.conflict("RUN_TOO_MANY_QUESTIONS");
        AgentRunQuestion q = questions.save(AgentRunQuestion.builder().tenantId(run.getTenantId()).runId(run.getId())
                .stepIndex(run.getCurrentStep()).question(question.trim()).build());
        runs.log(run.getId(), run.getCurrentStep(), "WARN", "QUESTION", "❓ Claude tem uma dúvida e está esperando a resposta:\n\n" + question.trim());
        notifier.notify(run, "Claude tem uma dúvida", question.trim());
        return q;
    }

    public AgentRunQuestion questionForRunner(AgentToken token, UUID runId, UUID questionId) {
        AgentRun run = runs.forRunner(token, runId);
        return questions.findByIdAndRunIdAndTenantId(questionId, run.getId(), run.getTenantId()).orElseThrow(() -> AiException.notFound("QUESTION"));
    }

    public List<AiDtos.QuestionView> questions(UUID tenantId, UUID runId) {
        AgentRun run = runs.get(tenantId, runId);
        return questions.findByRunIdAndTenantIdOrderByAskedAtAsc(run.getId(), tenantId).stream().map(AiDtos.QuestionView::of).toList();
    }

    /** Whoever started the run, or a moderator, answers; the agent's pending tool call picks the answer up. */
    @Transactional
    public AgentRunQuestion answer(UUID tenantId, UUID userId, UUID runId, UUID questionId, String answer) {
        AgentRun run = runs.get(tenantId, runId);
        runs.requireOwnerOrModerator(run, userId);
        AgentRunQuestion q = questions.findByIdAndRunIdAndTenantId(questionId, run.getId(), tenantId).orElseThrow(() -> AiException.notFound("QUESTION"));
        if (q.getAnsweredAt() != null) throw AiException.conflict("QUESTION_ALREADY_ANSWERED");
        q.setAnswer(answer.trim());
        q.setAnsweredAt(OffsetDateTime.now());
        q.setAnsweredBy(userId);
        questions.save(q);
        String who = users.findById(userId).map(u -> u.getName() != null ? u.getName() : "usuário").orElse("usuário");
        runs.log(run.getId(), q.getStepIndex(), "INFO", "ANSWER", "💬 Resposta de " + who + ":\n\n" + answer.trim());
        return q;
    }
}
