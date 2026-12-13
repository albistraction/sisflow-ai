package io.snortexware.sisflow.kb;

import io.snortexware.sisflow.controllers.BaseController;
import io.snortexware.sisflow.security.TenantContext;
import io.snortexware.sisflow.services.AuthorizationService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** Knowledge base in the app: developers read and edit; moderators change public settings and install the pipelines. */
@RestController
@RequestMapping("/kb")
@Validated
public class KbController extends BaseController {
    private final KbService kb;
    private final KbWorkflows kbWorkflows;
    private final TenantContext tenantContext;
    private final AuthorizationService authorizationService;

    public KbController(KbService kb, KbWorkflows kbWorkflows, TenantContext tenantContext, AuthorizationService authorizationService) {
        this.kb = kb;
        this.kbWorkflows = kbWorkflows;
        this.tenantContext = tenantContext;
        this.authorizationService = authorizationService;
    }

    @Override protected AuthorizationService authorizationService() { return authorizationService; }

    private KbService.Caller caller() {
        UUID user = tenantContext.getCurrentUser();
        requireDeveloper(user);
        return new KbService.Caller(tenantContext.getCurrentTenant(), user, null);
    }

    @GetMapping("/spaces")
    public List<KbDtos.SpaceView> spaces() { return kb.listSpaces(caller()); }

    @GetMapping("/projects/{projectId}")
    public KbDtos.SpaceView space(@PathVariable UUID projectId) { return kb.getSpace(caller(), projectId); }

    @PutMapping("/projects/{projectId}/settings")
    public KbDtos.SpaceView settings(@PathVariable UUID projectId, @Valid @RequestBody KbDtos.SettingsRequest req) {
        KbService.Caller c = caller();
        requireModerator(c.userId());
        return kb.updateSettings(c, projectId, req);
    }

    @GetMapping("/projects/{projectId}/documents")
    public List<KbDtos.DocumentSummary> documents(@PathVariable UUID projectId) { return kb.listDocuments(caller(), projectId); }

    @GetMapping("/projects/{projectId}/documents/{documentId}")
    public KbDtos.DocumentView document(@PathVariable UUID projectId, @PathVariable UUID documentId) {
        return kb.getDocument(caller(), projectId, documentId);
    }

    /** Creates a document (no baseVersion) or saves a new version of it (baseVersion = the version being edited). */
    @PutMapping("/projects/{projectId}/documents")
    public KbDtos.DocumentView save(@PathVariable UUID projectId, @Valid @RequestBody KbDtos.SaveDocumentRequest req) {
        return kb.save(caller(), projectId, req.path(), req.content(), req.baseVersion(), "manual");
    }

    @DeleteMapping("/projects/{projectId}/documents/{documentId}")
    public ResponseEntity<Void> delete(@PathVariable UUID projectId, @PathVariable UUID documentId) {
        kb.delete(caller(), projectId, documentId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/projects/{projectId}/documents/{documentId}/versions")
    public List<KbDtos.VersionView> versions(@PathVariable UUID projectId, @PathVariable UUID documentId) {
        return kb.history(caller(), projectId, documentId);
    }

    @GetMapping("/projects/{projectId}/documents/{documentId}/versions/{version}")
    public KbDtos.VersionContent version(@PathVariable UUID projectId, @PathVariable UUID documentId, @PathVariable int version) {
        return kb.version(caller(), projectId, documentId, version);
    }

    @GetMapping("/projects/{projectId}/schemas")
    public List<KbDtos.SchemaView> schemas(@PathVariable UUID projectId) { return kb.schemas(caller(), projectId); }

    @GetMapping("/search")
    public List<KbDtos.SearchHit> search(@RequestParam @Size(min = 2, max = 200) String q, @RequestParam(required = false) UUID projectId,
                                         @RequestParam(defaultValue = "30") int limit) {
        return kb.search(caller(), projectId, q, limit);
    }

    @PostMapping("/workflows/install")
    public ResponseEntity<KbDtos.InstallResult> installWorkflows() {
        KbService.Caller c = caller();
        requireModerator(c.userId());
        return ResponseEntity.status(HttpStatus.CREATED).body(kbWorkflows.install(c.tenantId(), c.userId()));
    }
}
