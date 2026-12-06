package io.snortexware.sisflow.ai;

import io.snortexware.sisflow.services.SecretCryptoService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Service
public class AdoConnectionService {
    static final String DEFAULT_QUERY = "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project " +
            "AND [System.AssignedTo] = @me AND [System.State] NOT IN ('Closed','Done','Removed','Resolved') " +
            "ORDER BY [System.ChangedDate] DESC";

    private final AdoConnectionRepository connections;
    private final AdoClient client;
    private final SecretCryptoService crypto;
    private final io.snortexware.sisflow.repositories.ProjectRepository projects;

    public AdoConnectionService(AdoConnectionRepository connections, AdoClient client, SecretCryptoService crypto,
                                io.snortexware.sisflow.repositories.ProjectRepository projects) {
        this.connections = connections;
        this.client = client;
        this.crypto = crypto;
        this.projects = projects;
    }

    public List<AdoConnection> list(UUID tenantId) { return connections.findByTenantIdOrderByCreatedAtDesc(tenantId); }

    public AdoConnection get(UUID tenantId, UUID id) {
        return connections.findByIdAndTenantId(id, tenantId).orElseThrow(() -> AiException.notFound("ADO_CONNECTION"));
    }

    @Transactional(noRollbackFor = AdoClient.AdoException.class)
    public AdoConnection save(UUID tenantId, UUID id, AiDtos.SaveAdoConnectionRequest req) { return save(tenantId, null, id, req); }

    @Transactional(noRollbackFor = AdoClient.AdoException.class)
    public AdoConnection save(UUID tenantId, UUID userId, UUID id, AiDtos.SaveAdoConnectionRequest req) {
        AdoConnection c = id == null ? AdoConnection.builder().tenantId(tenantId).enabled(true).build() : get(tenantId, id);
        if (id == null && (req.personalAccessToken() == null || req.personalAccessToken().isBlank()))
            throw AiException.badRequest("ADO_PAT_REQUIRED");
        c.setName(req.name().trim());
        c.setOrganizationUrl(client.normalizeOrganizationUrl(req.organizationUrl()));
        c.setProjectName(req.projectName().trim());
        if (req.personalAccessToken() != null && !req.personalAccessToken().isBlank())
            c.setPatEncrypted(crypto.encrypt(req.personalAccessToken().trim()));
        c.setDefaultRepository(blank(req.defaultRepository()));
        c.setDefaultTargetBranch(req.defaultTargetBranch() == null || req.defaultTargetBranch().isBlank() ? "main" : req.defaultTargetBranch().trim());
        c.setActiveState(req.activeState() == null || req.activeState().isBlank() ? "Active" : req.activeState().trim());
        c.setReviewState(blank(req.reviewState()));
        c.setDoneState(blank(req.doneState()));
        c.setDefaultQuery(blank(req.defaultQuery()));
        if (req.projectId() != null && projects.findByIdAndTenantId(req.projectId(), tenantId).isEmpty()) throw AiException.notFound("PROJECT");
        c.setProjectId(req.projectId());
        if (req.syncEnabled() != null) {
            if (req.syncEnabled() && req.projectId() == null) throw AiException.badRequest("ADO_SYNC_PROJECT_REQUIRED");
            if (req.syncEnabled() && (!c.isSyncEnabled() || c.getSyncUserId() == null) && userId != null) c.setSyncUserId(userId);
            c.setSyncEnabled(req.syncEnabled());
        }
        if (req.syncQuery() != null) {
            String q = blank(req.syncQuery());
            if (q != null && !q.toUpperCase().startsWith("SELECT")) throw AiException.badRequest("ADO_QUERY_INVALID");
            c.setSyncQuery(q);
        }
        if (connections.findByTenantIdOrderByCreatedAtDesc(tenantId).stream()
                .anyMatch(o -> o.getName().equalsIgnoreCase(c.getName()) && !o.getId().equals(c.getId())))
            throw AiException.conflict("ADO_CONNECTION_NAME_TAKEN");
        AdoConnection saved = connections.save(c);
        return test(saved);
    }

    @Transactional(noRollbackFor = AdoClient.AdoException.class)
    public AdoConnection test(AdoConnection c) {
        try {
            client.testConnection(c);
            c.setVerified(true);
            c.setLastError(null);
        } catch (AdoClient.AdoException e) {
            c.setVerified(false);
            c.setLastError(e.getMessage().split(":")[0]);
        }
        c.setLastCheckedAt(OffsetDateTime.now());
        return connections.save(c);
    }

    public List<AdoClient.WorkItem> workItems(AdoConnection c, String wiql, int top) {
        String query = wiql != null && !wiql.isBlank() ? wiql : c.getDefaultQuery() != null ? c.getDefaultQuery() : DEFAULT_QUERY;
        if (query.length() > 4000 || !query.trim().toUpperCase().startsWith("SELECT")) throw AiException.badRequest("ADO_QUERY_INVALID");
        return client.queryWorkItems(c, query, top);
    }

    @Transactional
    public void delete(UUID tenantId, UUID id) { connections.delete(get(tenantId, id)); }

    private static String blank(String v) { return v == null || v.isBlank() ? null : v.trim(); }
}
