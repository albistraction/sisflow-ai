package io.snortexware.sisflow.ai;

import io.snortexware.sisflow.security.TenantContext;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** Pipeline of a run's pull request and the questions the agent asked, for people in the app. Tenant-scoped. */
@RestController
@RequestMapping("/ai")
public class RunInsightsController {
    private final TenantContext tenant;
    private final RunInsightsService insights;

    public RunInsightsController(TenantContext tenant, RunInsightsService insights) {
        this.tenant = tenant;
        this.insights = insights;
    }

    private UUID tenantId() { return tenant.getCurrentTenant(); }
    private UUID userId() { return tenant.getCurrentUser(); }

    /** Latest pull request pipeline of each card, for the board. */
    @GetMapping("/pr-pipelines")
    public List<AiDtos.PrPipelineView> prPipelines() { return insights.prPipelines(tenantId()); }

    @GetMapping("/runs/{id}/pr-pipeline")
    public ResponseEntity<AiDtos.PrPipelineView> prPipeline(@PathVariable UUID id) {
        return insights.prPipeline(tenantId(), id).map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    /** Asks the run's runner to read the pipeline again: poll /ai/workspace-commands/{id}, then read the pipeline. */
    @PostMapping("/runs/{id}/pr-pipeline/refresh")
    public ResponseEntity<AiDtos.CommandView> refreshPrPipeline(@PathVariable UUID id) {
        RunnerCommand c = insights.refreshPrChecks(tenantId(), userId(), id);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(new AiDtos.CommandView(c.getId(), c.getType().name(), c.getStatus().name(), null, null));
    }

    @GetMapping("/runs/{id}/questions")
    public List<AiDtos.QuestionView> questions(@PathVariable UUID id) { return insights.questions(tenantId(), id); }

    @PostMapping("/runs/{id}/questions/{questionId}/answer")
    public AiDtos.QuestionView answer(@PathVariable UUID id, @PathVariable UUID questionId, @Valid @RequestBody AiDtos.AnswerRequest req) {
        return AiDtos.QuestionView.of(insights.answer(tenantId(), userId(), id, questionId, req.answer()));
    }
}
