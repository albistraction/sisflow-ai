package io.snortexware.sisflow.kb;

import com.fasterxml.jackson.databind.JsonNode;
import io.snortexware.sisflow.ai.AgentToken;
import io.snortexware.sisflow.ai.AiException;
import io.snortexware.sisflow.security.AgentTokenAuthFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Knowledge base for the runner, the MCP server and CI (agent tokens only, see AgentTokenAuthFilter): resolve the
 * project of a repository, read/search/write documents, mirror the repository's KB folder, export app edits back
 * and upload canonical schemas. A token bound to a customer only reaches that customer's projects.
 */
@RestController
@RequestMapping("/agent/v1/kb")
@Validated
public class KbAgentController {
    private final KbService kb;
    private final io.snortexware.sisflow.repositories.ScmIntegrationRepository repos;

    public KbAgentController(KbService kb, io.snortexware.sisflow.repositories.ScmIntegrationRepository repos) {
        this.kb = kb;
        this.repos = repos;
    }

    private static KbService.Caller caller(HttpServletRequest request) {
        Object token = request.getAttribute(AgentTokenAuthFilter.TOKEN_ATTRIBUTE);
        if (!(token instanceof AgentToken t)) throw AiException.forbidden();
        return new KbService.Caller(t.getTenantId(), t.getUserId(), t.getCustomerId());
    }

    /** The project (and KB settings) of a repository, by the slug the runner knows (host/owner/name). */
    @GetMapping("/resolve")
    public KbDtos.SpaceView resolve(HttpServletRequest request, @RequestParam @Size(min = 3, max = 300) String repo) {
        KbService.Caller c = caller(request);
        var r = repos.findByTenantIdAndSlug(c.tenantId(), repo.trim().toLowerCase(java.util.Locale.ROOT))
                .filter(x -> x.getProject() != null).orElseThrow(() -> AiException.notFound("REPOSITORY"));
        return kb.getSpace(c, r.getProject().getId());
    }

    @GetMapping("/spaces")
    public List<KbDtos.SpaceView> spaces(HttpServletRequest request) { return kb.listSpaces(caller(request)); }

    @GetMapping("/projects/{projectId}/documents")
    public List<KbDtos.DocumentSummary> documents(HttpServletRequest request, @PathVariable UUID projectId) {
        return kb.listDocuments(caller(request), projectId);
    }

    @GetMapping("/projects/{projectId}/document")
    public KbDtos.DocumentView document(HttpServletRequest request, @PathVariable UUID projectId, @RequestParam @Size(max = 300) String path) {
        return kb.getDocumentByPath(caller(request), projectId, path);
    }

    @PutMapping("/projects/{projectId}/document")
    public KbDtos.DocumentView write(HttpServletRequest request, @PathVariable UUID projectId, @Valid @RequestBody KbDtos.WriteDocumentRequest req) {
        return kb.save(caller(request), projectId, req.path(), req.content(), req.baseVersion(), "ai");
    }

    @GetMapping("/search")
    public List<KbDtos.SearchHit> search(HttpServletRequest request, @RequestParam @Size(min = 2, max = 200) String q,
                                         @RequestParam(required = false) UUID projectId, @RequestParam(defaultValue = "20") int limit) {
        return kb.search(caller(request), projectId, q, limit);
    }

    @PostMapping("/projects/{projectId}/sync")
    public KbDtos.SyncPushResult sync(HttpServletRequest request, @PathVariable UUID projectId, @Valid @RequestBody KbDtos.SyncPushRequest req) {
        return kb.syncPush(caller(request), projectId, req);
    }

    @GetMapping("/projects/{projectId}/pending")
    public List<KbDtos.PendingExport> pending(HttpServletRequest request, @PathVariable UUID projectId) {
        return kb.pending(caller(request), projectId);
    }

    @PostMapping("/projects/{projectId}/pending/ack")
    public Map<String, Integer> ack(HttpServletRequest request, @PathVariable UUID projectId, @Valid @RequestBody KbDtos.AckRequest req) {
        return Map.of("acknowledged", kb.ack(caller(request), projectId, req));
    }

    @PostMapping("/projects/{projectId}/schemas")
    public List<KbDtos.SchemaResult> uploadSchema(HttpServletRequest request, @PathVariable UUID projectId, @RequestBody JsonNode schema) {
        return kb.uploadSchema(caller(request), projectId, schema);
    }

    @GetMapping("/projects/{projectId}/schemas")
    public List<KbDtos.SchemaView> schemas(HttpServletRequest request, @PathVariable UUID projectId) {
        return kb.schemas(caller(request), projectId);
    }
}
