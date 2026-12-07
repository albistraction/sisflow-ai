package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.snortexware.sisflow.repositories.UserProfileRepository;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class RunInsightsServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final AgentRunRepository runRepository = mock(AgentRunRepository.class);
    private final AgentRunService runs = mock(AgentRunService.class);
    private final AgentRunQuestionRepository questions = mock(AgentRunQuestionRepository.class);
    private final RunnerCommandService commands = mock(RunnerCommandService.class);
    private final RunNotifier notifier = mock(RunNotifier.class);
    private final RunInsightsService service = new RunInsightsService(runRepository, runs, questions, commands, notifier,
            mock(UserProfileRepository.class), mapper, mock(TaskContextService.class));

    private final UUID tenant = UUID.randomUUID();
    private final UUID owner = UUID.randomUUID();

    private AgentRun run() {
        return AgentRun.builder().id(UUID.randomUUID()).tenantId(tenant).startedBy(owner).itemKey("AB#1").title("T")
                .status(AgentRun.Status.RUNNING).pullRequestUrl("https://github.com/acme/app/pull/1").build();
    }

    @Test void overallStatusComesFromTheStagesNotFromWhatTheRunnerClaims() throws Exception {
        JsonNode body = mapper.readTree("""
                {"status":"SUCCESS","provider":"GITHUB","pipelines":[
                  {"name":"CI","url":"https://github.com/acme/app/actions/runs/1","stages":[
                    {"name":"build","status":"SUCCESS","durationSec":42},
                    {"name":"test","status":"failed","url":"javascript:alert(1)"},
                    {"name":"deploy","status":"whatever"}]}]}""");
        ObjectNode out = RunInsightsService.normalize(mapper, body);
        assertEquals("FAILED", out.path("status").asText());
        JsonNode stages = out.path("pipelines").get(0).path("stages");
        assertEquals("FAILED", stages.get(1).path("status").asText());
        assertFalse(stages.get(1).has("url"), "only https links are kept");
        assertEquals("PENDING", stages.get(2).path("status").asText(), "unknown statuses are not trusted");
        assertEquals(42, stages.get(0).path("durationSec").asInt());
    }

    @Test void noPipelinesMeansNoneAndRunningWins() throws Exception {
        assertEquals("NONE", RunInsightsService.normalize(mapper, mapper.readTree("{\"pipelines\":[]}")).path("status").asText());
        JsonNode running = mapper.readTree("{\"pipelines\":[{\"name\":\"CI\",\"stages\":[{\"name\":\"a\",\"status\":\"SUCCESS\"},{\"name\":\"b\",\"status\":\"RUNNING\"}]}]}");
        assertEquals("RUNNING", RunInsightsService.normalize(mapper, running).path("status").asText());
        assertThrows(AiException.class, () -> RunInsightsService.normalize(mapper, mapper.readTree("[]")));
    }

    @Test void snapshotIsBounded() {
        ObjectNode body = mapper.createObjectNode();
        var pipelines = body.putArray("pipelines");
        for (int i = 0; i < 100; i++) {
            var stages = pipelines.addObject().put("name", "p" + i).putArray("stages");
            for (int j = 0; j < 200; j++) stages.addObject().put("name", "x".repeat(500)).put("status", "SUCCESS");
        }
        ObjectNode out = RunInsightsService.normalize(mapper, body);
        assertEquals(RunInsightsService.MAX_PIPELINES, out.path("pipelines").size());
        assertEquals(RunInsightsService.MAX_STAGES, out.path("pipelines").get(0).path("stages").size());
        assertEquals(200, out.path("pipelines").get(0).path("stages").get(0).path("name").asText().length());
    }

    @Test void aFailedPipelineNotifiesOnceWhoStartedTheRun() throws Exception {
        AgentRun run = run();
        AgentToken token = mock(AgentToken.class);
        when(runs.forRunner(token, run.getId())).thenReturn(run);
        JsonNode failed = mapper.readTree("{\"pipelines\":[{\"name\":\"CI\",\"stages\":[{\"name\":\"test\",\"status\":\"FAILED\"}]}]}");
        assertEquals("FAILED", service.savePrChecks(token, run.getId(), failed));
        assertEquals("FAILED", service.savePrChecks(token, run.getId(), failed));
        verify(notifier, times(1)).notify(eq(run), eq("Pipeline do PR falhou"), contains("CI › test"));
        assertEquals("FAILED", run.getPrChecksStatus());
        assertNotNull(run.getPrChecksUpdatedAt());
    }

    /** Regression: only who started the run (or a moderator) may answer the agent or make the runner work. */
    @Test void onlyTheOwnerOrAModeratorAnswersAndRefreshes() {
        AgentRun run = run();
        UUID stranger = UUID.randomUUID();
        when(runs.get(tenant, run.getId())).thenReturn(run);
        doThrow(AiException.forbidden()).when(runs).requireOwnerOrModerator(run, stranger);
        AiException answer = assertThrows(AiException.class, () -> service.answer(tenant, stranger, run.getId(), UUID.randomUUID(), "x"));
        assertEquals(HttpStatus.FORBIDDEN, answer.getStatus());
        AiException refresh = assertThrows(AiException.class, () -> service.refreshPrChecks(tenant, stranger, run.getId()));
        assertEquals(HttpStatus.FORBIDDEN, refresh.getStatus());
        verifyNoInteractions(questions, commands);
    }

    /** Regression: a question is looked up inside its run and tenant, never by id alone. */
    @Test void aQuestionOfAnotherRunIsNotFound() {
        AgentRun run = run();
        UUID questionId = UUID.randomUUID();
        when(runs.get(tenant, run.getId())).thenReturn(run);
        when(questions.findByIdAndRunIdAndTenantId(questionId, run.getId(), tenant)).thenReturn(Optional.empty());
        AiException e = assertThrows(AiException.class, () -> service.answer(tenant, owner, run.getId(), questionId, "x"));
        assertEquals(HttpStatus.NOT_FOUND, e.getStatus());
    }

    @Test void anAnswerIsStoredOnceAndAQuestionNotifies() {
        AgentRun run = run();
        AgentToken token = mock(AgentToken.class);
        when(runs.activeForRunner(token, run.getId())).thenReturn(run);
        when(questions.save(any())).thenAnswer(i -> i.getArgument(0));
        AgentRunQuestion q = service.ask(token, run.getId(), "  Qual banco?  ");
        assertEquals("Qual banco?", q.getQuestion());
        verify(notifier).notify(run, "Claude tem uma dúvida", "Qual banco?");

        q.setId(UUID.randomUUID());
        when(runs.get(tenant, run.getId())).thenReturn(run);
        when(questions.findByIdAndRunIdAndTenantId(q.getId(), run.getId(), tenant)).thenReturn(Optional.of(q));
        assertEquals("Postgres", service.answer(tenant, owner, run.getId(), q.getId(), "Postgres").getAnswer());
        assertNotNull(q.getAnsweredAt());
        AiException again = assertThrows(AiException.class, () -> service.answer(tenant, owner, run.getId(), q.getId(), "outro"));
        assertEquals(HttpStatus.CONFLICT, again.getStatus());

        when(questions.countByRunId(run.getId())).thenReturn((long) RunInsightsService.MAX_QUESTIONS_PER_RUN);
        assertEquals(HttpStatus.CONFLICT, assertThrows(AiException.class, () -> service.ask(token, run.getId(), "mais uma")).getStatus());
        assertTrue(OffsetDateTime.now().isAfter(q.getAskedAt() == null ? OffsetDateTime.MIN : q.getAskedAt().minusSeconds(1)));
    }
}
