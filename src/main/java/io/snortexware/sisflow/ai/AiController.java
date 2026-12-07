package io.snortexware.sisflow.ai;

import io.snortexware.sisflow.security.TenantContext;
import io.snortexware.sisflow.services.AuthorizationService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/**
 * Browser-facing API of the AI pipeline (cookie session). Function policy lives in EndpointPolicyFilter:
 * ADO connections → admin; workflow mutations → moderator; runs and tokens → developer.
 */
@RestController
@RequestMapping("/ai")
public class AiController {
    private final TenantContext tenant;
    private final AuthorizationService authorization;
    private final AgentTokenService tokenService;
    private final AgentTokenRepository tokenRepository;
    private final AdoConnectionService adoConnections;
    private final AgentWorkflowService workflows;
    private final AgentRunService runs;
    private final GitAccountService gitAccounts;
    private final RepositoryService repositories;
    private final io.snortexware.sisflow.repositories.CustomerRepository customers;
    private final AdoBoardSyncService adoSync;
    private final AdoItemService adoItems;

    public AiController(TenantContext tenant, AuthorizationService authorization, AgentTokenService tokenService,
                        AgentTokenRepository tokenRepository, AdoConnectionService adoConnections,
                        AgentWorkflowService workflows, AgentRunService runs, GitAccountService gitAccounts,
                        RepositoryService repositories, io.snortexware.sisflow.repositories.CustomerRepository customers,
                        AdoBoardSyncService adoSync, AdoItemService adoItems) {
        this.adoSync = adoSync;
        this.adoItems = adoItems;
        this.gitAccounts = gitAccounts;
        this.repositories = repositories;
        this.customers = customers;
        this.tenant = tenant;
        this.authorization = authorization;
        this.tokenService = tokenService;
        this.tokenRepository = tokenRepository;
        this.adoConnections = adoConnections;
        this.workflows = workflows;
        this.runs = runs;
    }

    private UUID tenantId() { return tenant.getCurrentTenant(); }
    private UUID userId() { return tenant.getCurrentUser(); }

    // ── Agent tokens ──────────────────────────────────────────────────────────

    @GetMapping("/tokens")
    public List<AiDtos.TokenView> tokens() {
        return tokenRepository.findByTenantIdAndUserIdOrderByCreatedAtDesc(tenantId(), userId()).stream().map(this::tokenView).toList();
    }

    private AiDtos.TokenView tokenView(AgentToken t) {
        String customerName = t.getCustomerId() == null ? null
                : customers.findByIdAndTenant_Id(t.getCustomerId(), tenantId()).map(c -> c.getName()).orElse(null);
        return AiDtos.TokenView.of(t, customerName);
    }

    @PostMapping("/tokens")
    public ResponseEntity<AiDtos.IssuedTokenView> createToken(@Valid @RequestBody AiDtos.CreateTokenRequest req) {
        boolean tenantWide = Boolean.TRUE.equals(req.tenantWide());
        if (tenantWide && !authorization.isAdminOrAbove(userId())) throw AiException.forbidden();
        UUID customerId = req.customerId() == null ? null : repositories.resolveCustomer(tenantId(), req.customerId()).getId();
        AgentTokenService.IssuedToken issued = tokenService.issue(tenantId(), userId(), req.name(), tenantWide, req.expiresInDays(), customerId);
        return ResponseEntity.status(HttpStatus.CREATED).body(new AiDtos.IssuedTokenView(tokenView(issued.token()), issued.plaintext()));
    }

    @DeleteMapping("/tokens/{id}") @Transactional
    public ResponseEntity<Void> revokeToken(@PathVariable UUID id) {
        AgentToken token = tokenRepository.findByIdAndTenantId(id, tenantId()).orElseThrow(() -> AiException.notFound("TOKEN"));
        if (!token.getUserId().equals(userId()) && !authorization.isAdminOrAbove(userId())) throw AiException.notFound("TOKEN");
        if (token.getRevokedAt() == null) { token.setRevokedAt(OffsetDateTime.now()); tokenRepository.save(token); }
        return ResponseEntity.noContent().build();
    }

    // ── Azure DevOps ──────────────────────────────────────────────────────────

    @GetMapping("/ado/connections")
    public List<AiDtos.AdoConnectionView> adoConnections() {
        return adoConnections.list(tenantId()).stream().map(AiDtos.AdoConnectionView::of).toList();
    }

    @PostMapping("/ado/connections")
    public ResponseEntity<AiDtos.AdoConnectionView> createAdo(@Valid @RequestBody AiDtos.SaveAdoConnectionRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(AiDtos.AdoConnectionView.of(adoConnections.save(tenantId(), userId(), null, req)));
    }

    @PutMapping("/ado/connections/{id}")
    public AiDtos.AdoConnectionView updateAdo(@PathVariable UUID id, @Valid @RequestBody AiDtos.SaveAdoConnectionRequest req) {
        return AiDtos.AdoConnectionView.of(adoConnections.save(tenantId(), userId(), id, req));
    }

    @PostMapping("/ado/connections/{id}/test")
    public AiDtos.AdoConnectionView testAdo(@PathVariable UUID id) {
        return AiDtos.AdoConnectionView.of(adoConnections.test(adoConnections.get(tenantId(), id)));
    }

    /** Brings the connection's work items to the board now (also runs every 2 minutes when sync is on). */
    @GetMapping("/ado/items/{ticketId}/fields")
    public List<AdoClient.FieldDef> adoItemFields(@PathVariable UUID ticketId) {
        return adoItems.fieldDefs(tenantId(), userId(), ticketId);
    }

    @GetMapping("/ado/items/{ticketId}/people")
    public List<AdoItemService.Person> adoItemPeople(@PathVariable UUID ticketId) {
        return adoItems.people(tenantId(), userId(), ticketId);
    }

    @PatchMapping("/ado/items/{ticketId}")
    public io.snortexware.sisflow.entities.Ticket adoItemUpdate(@PathVariable UUID ticketId, @jakarta.validation.Valid @RequestBody AiDtos.AdoFieldsRequest req) {
        return adoItems.update(tenantId(), userId(), ticketId, req.fields());
    }

    @GetMapping("/ado/items/{ticketId}/states")
    public List<AdoClient.StateInfo> adoItemStates(@PathVariable UUID ticketId) { return adoItems.states(tenantId(), userId(), ticketId); }

    @GetMapping("/ado/items/{ticketId}/layout")
    public com.fasterxml.jackson.databind.JsonNode adoItemLayout(@PathVariable UUID ticketId) { return adoItems.layout(tenantId(), userId(), ticketId); }

    @PostMapping("/ado/items/{ticketId}/move")
    public io.snortexware.sisflow.entities.Ticket adoItemMove(@PathVariable UUID ticketId, @jakarta.validation.Valid @RequestBody AiDtos.AdoMoveRequest req) {
        return adoItems.move(tenantId(), userId(), ticketId, req);
    }

    @PostMapping("/ado/discover")
    public AiDtos.AdoDiscoverView adoDiscover(@jakarta.validation.Valid @RequestBody AiDtos.AdoDiscoverRequest req) {
        if (!authorization.isAdminOrAbove(userId())) throw AiException.forbidden();
        return adoConnections.discover(tenantId(), req);
    }

    @PutMapping("/ado/connections/{id}/board")
    public AiDtos.AdoConnectionView adoSelectBoard(@PathVariable UUID id, @jakarta.validation.Valid @RequestBody AiDtos.AdoSelectBoardRequest req) {
        if (!authorization.isAdminOrAbove(userId())) throw AiException.forbidden();
        return AiDtos.AdoConnectionView.of(adoConnections.selectBoard(tenantId(), userId(), id, req));
    }

    @GetMapping("/ado/connections/{id}/board")
    public com.fasterxml.jackson.databind.JsonNode adoBoard(@PathVariable UUID id, @RequestParam(defaultValue = "false") boolean refresh) {
        return adoConnections.board(tenantId(), id, refresh);
    }

    @PostMapping("/ado/connections/{id}/sync")
    public AiDtos.AdoConnectionView syncAdo(@PathVariable UUID id) {
        adoSync.sync(tenantId(), id);
        return AiDtos.AdoConnectionView.of(adoConnections.get(tenantId(), id));
    }

    @DeleteMapping("/ado/connections/{id}")
    public ResponseEntity<Void> deleteAdo(@PathVariable UUID id) {
        adoConnections.delete(tenantId(), id);
        return ResponseEntity.noContent().build();
    }

    /** Lists work items with the connection's WIQL (default: open items assigned to the PAT owner). */
    @GetMapping("/ado/connections/{id}/work-items")
    public List<AdoClient.WorkItem> adoWorkItems(@PathVariable UUID id, @RequestParam(required = false) String wiql,
                                                 @RequestParam(defaultValue = "50") int top) {
        if (wiql != null && !authorization.isModeratorOrAbove(userId())) wiql = null;
        return adoConnections.workItems(adoConnections.get(tenantId(), id), wiql, top);
    }

    // ── Git accounts (per user) ───────────────────────────────────────────────

    @GetMapping("/git-accounts")
    public List<AiDtos.GitAccountView> gitAccounts() {
        return gitAccounts.list(tenantId(), userId()).stream().map(AiDtos.GitAccountView::of).toList();
    }

    @PostMapping("/git-accounts")
    public ResponseEntity<AiDtos.GitAccountView> createGitAccount(@Valid @RequestBody AiDtos.SaveGitAccountRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(AiDtos.GitAccountView.of(gitAccounts.save(tenantId(), userId(), null, req)));
    }

    @PutMapping("/git-accounts/{id}")
    public AiDtos.GitAccountView updateGitAccount(@PathVariable UUID id, @Valid @RequestBody AiDtos.SaveGitAccountRequest req) {
        return AiDtos.GitAccountView.of(gitAccounts.save(tenantId(), userId(), id, req));
    }

    @PostMapping("/git-accounts/{id}/test")
    public AiDtos.GitAccountView testGitAccount(@PathVariable UUID id) {
        return AiDtos.GitAccountView.of(gitAccounts.test(gitAccounts.get(tenantId(), userId(), id)));
    }

    @DeleteMapping("/git-accounts/{id}")
    public ResponseEntity<Void> deleteGitAccount(@PathVariable UUID id) {
        gitAccounts.delete(tenantId(), userId(), id);
        return ResponseEntity.noContent().build();
    }

    /** Lists the account's repositories (server API, or a runner command for GitHub Enterprise behind a VPN). */
    @PostMapping("/git-accounts/{id}/remote-repos")
    public AiDtos.RemoteResult remoteRepos(@PathVariable UUID id) {
        return repositories.remoteRepos(tenantId(), userId(), id, null);
    }

    @PostMapping("/git-accounts/{id}/remote-repos/create")
    public AiDtos.RemoteResult createRemoteRepo(@PathVariable UUID id, @Valid @RequestBody AiDtos.CreateRemoteRepoRequest req) {
        return repositories.createRemote(tenantId(), userId(), id, null, req);
    }

    @PostMapping("/ado/connections/{id}/remote-repos")
    public AiDtos.RemoteResult adoRemoteRepos(@PathVariable UUID id) {
        return repositories.remoteRepos(tenantId(), userId(), null, id);
    }

    @PostMapping("/ado/connections/{id}/remote-repos/create")
    public AiDtos.RemoteResult adoCreateRemoteRepo(@PathVariable UUID id, @Valid @RequestBody AiDtos.CreateRemoteRepoRequest req) {
        return repositories.createRemote(tenantId(), userId(), null, id, req);
    }

    @GetMapping("/runner-commands/{id}")
    public AiDtos.RemoteResult runnerCommand(@PathVariable UUID id) {
        return repositories.commandResult(tenantId(), userId(), id);
    }

    // ── Repositories ──────────────────────────────────────────────────────────

    @GetMapping("/repositories")
    public List<AiDtos.RepositoryView> repositories() {
        return repositories.list(tenantId(), userId());
    }

    @PostMapping("/repositories")
    public ResponseEntity<AiDtos.RepositoryView> linkRepository(@Valid @RequestBody AiDtos.LinkRepositoryRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(repositories.view(repositories.link(tenantId(), userId(), req), userId()));
    }

    @PutMapping("/repositories/{id}")
    public AiDtos.RepositoryView updateRepository(@PathVariable UUID id, @Valid @RequestBody AiDtos.UpdateRepositoryRequest req) {
        return repositories.view(repositories.update(tenantId(), id, req), userId());
    }

    @DeleteMapping("/repositories/{id}")
    public ResponseEntity<Void> deleteRepository(@PathVariable UUID id) {
        repositories.delete(tenantId(), id);
        return ResponseEntity.noContent().build();
    }

    /** Project and repositories a Play on this card would use. */
    @GetMapping("/runs/preview")
    public AiDtos.RunPreview preview(@RequestParam(required = false) UUID ticketId, @RequestParam(required = false) UUID adoConnectionId) {
        return repositories.preview(tenantId(), userId(), ticketId, adoConnectionId);
    }

    // ── Workflows ─────────────────────────────────────────────────────────────

    @GetMapping("/workflows")
    public List<AiDtos.WorkflowView> workflows() {
        return workflows.list(tenantId(), userId()).stream().map(workflows::view).toList();
    }

    @GetMapping("/workflows/templates")
    public List<WorkflowDefinition.Template> templates() {
        return WorkflowDefinition.templates();
    }

    @PostMapping("/workflows")
    public ResponseEntity<AiDtos.WorkflowView> createWorkflow(@Valid @RequestBody AiDtos.SaveWorkflowRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(workflows.view(workflows.save(tenantId(), userId(), null, req)));
    }

    @PutMapping("/workflows/{id}")
    public AiDtos.WorkflowView updateWorkflow(@PathVariable UUID id, @Valid @RequestBody AiDtos.SaveWorkflowRequest req) {
        return workflows.view(workflows.save(tenantId(), userId(), id, req));
    }

    @PostMapping("/workflows/{id}/default")
    public ResponseEntity<Void> makeDefault(@PathVariable UUID id) {
        workflows.makeDefault(tenantId(), id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/workflows/{id}")
    public ResponseEntity<Void> deleteWorkflow(@PathVariable UUID id) {
        workflows.delete(tenantId(), id);
        return ResponseEntity.noContent().build();
    }

    // ── Runs ──────────────────────────────────────────────────────────────────

    @GetMapping("/runs")
    public List<AiDtos.RunView> runs(@RequestParam(required = false) UUID ticketId, @RequestParam(defaultValue = "50") int limit) {
        return runs.list(tenantId(), ticketId, limit).stream().map(runs::view).toList();
    }

    @PostMapping("/runs")
    public ResponseEntity<AiDtos.RunView> start(@Valid @RequestBody AiDtos.StartRunRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(runs.view(runs.start(tenantId(), userId(), req)));
    }

    @GetMapping("/runs/{id}")
    public AiDtos.RunView run(@PathVariable UUID id) {
        return runs.view(runs.get(tenantId(), id));
    }

    @GetMapping("/runs/{id}/events")
    public List<AiDtos.EventView> events(@PathVariable UUID id, @RequestParam(defaultValue = "0") long after) {
        return runs.events(tenantId(), id, after);
    }

    @PostMapping("/runs/{id}/cancel")
    public AiDtos.RunView cancel(@PathVariable UUID id) { return runs.view(runs.cancel(tenantId(), userId(), id)); }

    @PostMapping("/runs/{id}/approve")
    public AiDtos.RunView approve(@PathVariable UUID id) { return runs.view(runs.approve(tenantId(), userId(), id)); }

    @PostMapping("/runs/{id}/retry")
    public ResponseEntity<AiDtos.RunView> retry(@PathVariable UUID id, @RequestParam(defaultValue = "false") boolean restart) {
        return ResponseEntity.status(HttpStatus.CREATED).body(runs.view(runs.retry(tenantId(), userId(), id, restart)));
    }
}
