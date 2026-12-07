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
        String team = blank(req.boardTeam()), board = blank(req.boardName());
        if (!java.util.Objects.equals(team, c.getBoardTeam()) || !java.util.Objects.equals(board, c.getBoardName())) {
            c.setBoardTeam(team);
            c.setBoardName(team == null ? null : board);
            c.setBoardConfig(null);
            c.setBoardConfigAt(null);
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

    // ── Mirrored ADO board ───────────────────────────────────────────────────

    private static final com.fasterxml.jackson.databind.ObjectMapper JSON = new com.fasterxml.jackson.databind.ObjectMapper();
    private static final long BOARD_TTL_MINUTES = 10;

    /** Projects / teams / boards the token reaches. Uses a saved connection's token, or one being typed in the form. */
    public AiDtos.AdoDiscoverView discover(UUID tenantId, AiDtos.AdoDiscoverRequest req) {
        AdoConnection probe;
        if (req.personalAccessToken() != null && !req.personalAccessToken().isBlank()) {
            if (req.organizationUrl() == null || req.organizationUrl().isBlank()) throw AiException.badRequest("ADO_ORGANIZATION_REQUIRED");
            probe = AdoConnection.builder().tenantId(tenantId).organizationUrl(client.normalizeOrganizationUrl(req.organizationUrl()))
                    .patEncrypted(crypto.encrypt(req.personalAccessToken().trim())).build();
        } else if (req.connectionId() != null) {
            AdoConnection saved = get(tenantId, req.connectionId());
            probe = AdoConnection.builder().tenantId(tenantId).organizationUrl(saved.getOrganizationUrl()).patEncrypted(saved.getPatEncrypted()).build();
        } else throw AiException.badRequest("ADO_PAT_REQUIRED");
        try {
            List<String> projectNames = client.projects(probe);
            List<String> teams = req.project() == null || req.project().isBlank() ? List.of() : client.teams(probe, req.project().trim());
            List<String> boards = teams.isEmpty() || req.team() == null || req.team().isBlank() ? List.of()
                    : client.boards(probe, req.project().trim(), req.team().trim());
            return new AiDtos.AdoDiscoverView(projectNames, teams, boards);
        } catch (AdoClient.AdoException e) {
            throw new AiException(org.springframework.http.HttpStatus.BAD_GATEWAY, e.getMessage().split(":")[0]);
        }
    }

    /** Points the connection at another ADO project / team / board and reads that board's definition right away. */
    @Transactional(noRollbackFor = AdoClient.AdoException.class)
    public AdoConnection selectBoard(UUID tenantId, UUID userId, UUID id, AiDtos.AdoSelectBoardRequest req) {
        AdoConnection c = get(tenantId, id);
        if (c.getProjectId() == null) throw AiException.badRequest("ADO_SYNC_PROJECT_REQUIRED");
        String previousProject = c.getProjectName(), previousTeam = c.getBoardTeam(), previousBoard = c.getBoardName();
        c.setProjectName(req.project().trim());
        c.setBoardTeam(req.team().trim());
        c.setBoardName(req.board().trim());
        try {
            com.fasterxml.jackson.databind.node.ObjectNode def = client.boardDefinition(c, c.getBoardTeam(), c.getBoardName());
            c.setBoardConfig(def.toString());
            c.setBoardConfigAt(java.time.OffsetDateTime.now());
        } catch (AdoClient.AdoException e) {
            c.setProjectName(previousProject); c.setBoardTeam(previousTeam); c.setBoardName(previousBoard);
            throw new AiException(org.springframework.http.HttpStatus.BAD_GATEWAY, e.getMessage().split(":")[0]);
        }
        if (!c.isSyncEnabled()) { c.setSyncEnabled(true); if (c.getSyncUserId() == null) c.setSyncUserId(userId); }
        return connections.save(c);
    }

    /** The mirrored board's definition (cached for a few minutes); null when the connection mirrors no board. */
    @Transactional(noRollbackFor = AdoClient.AdoException.class)
    public com.fasterxml.jackson.databind.JsonNode board(UUID tenantId, UUID id, boolean refresh) {
        AdoConnection c = get(tenantId, id);
        return board(c, refresh);
    }

    com.fasterxml.jackson.databind.JsonNode board(AdoConnection c, boolean refresh) {
        if (c.getBoardTeam() == null || c.getBoardName() == null) return null;
        boolean stale = c.getBoardConfigAt() == null || c.getBoardConfigAt().isBefore(java.time.OffsetDateTime.now().minusMinutes(BOARD_TTL_MINUTES));
        if (c.getBoardConfig() != null && !refresh && !stale) return parse(c.getBoardConfig());
        try {
            com.fasterxml.jackson.databind.node.ObjectNode def = client.boardDefinition(c, c.getBoardTeam(), c.getBoardName());
            c.setBoardConfig(def.toString());
            c.setBoardConfigAt(java.time.OffsetDateTime.now());
            connections.save(c);
            return def;
        } catch (AdoClient.AdoException e) {
            if (c.getBoardConfig() != null) return parse(c.getBoardConfig()); // ADO unreachable: keep showing the last definition
            throw new AiException(org.springframework.http.HttpStatus.BAD_GATEWAY, e.getMessage().split(":")[0]);
        }
    }

    private static com.fasterxml.jackson.databind.JsonNode parse(String json) {
        try { return JSON.readTree(json); } catch (Exception e) { return null; }
    }

    /**
     * WIQL for the items of the mirrored board, built from its definition: the board's item types, the team's areas and
     * the states mapped to its columns. Items in the last column only while recently changed, as the board itself does.
     */
    public static String boardQuery(com.fasterxml.jackson.databind.JsonNode def) {
        if (def == null) return null;
        java.util.Set<String> types = new java.util.LinkedHashSet<>(), states = new java.util.LinkedHashSet<>(), doneStates = new java.util.LinkedHashSet<>();
        for (com.fasterxml.jackson.databind.JsonNode col : def.path("board").path("columns")) {
            boolean outgoing = "outgoing".equalsIgnoreCase(col.path("columnType").asText());
            col.path("stateMappings").fields().forEachRemaining(m -> {
                types.add(m.getKey());
                states.add(m.getValue().asText());
                if (outgoing) doneStates.add(m.getValue().asText());
            });
        }
        if (types.isEmpty()) return null;
        StringBuilder q = new StringBuilder("SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.WorkItemType] IN (")
                .append(quoted(types)).append(") AND [System.State] IN (").append(quoted(states)).append(")");
        com.fasterxml.jackson.databind.JsonNode tfv = def.path("teamFieldValues");
        String field = tfv.path("field").path("referenceName").asText("");
        List<String> areas = new java.util.ArrayList<>();
        if (field.matches("[A-Za-z0-9_.]+")) for (com.fasterxml.jackson.databind.JsonNode v : tfv.path("values"))
            areas.add("[" + field + "] " + (v.path("includeChildren").asBoolean() ? "UNDER" : "=") + " '" + v.path("value").asText().replace("'", "''") + "'");
        if (!areas.isEmpty()) q.append(" AND (").append(String.join(" OR ", areas)).append(")");
        if (!doneStates.isEmpty()) q.append(" AND ([System.State] NOT IN (").append(quoted(doneStates)).append(") OR [System.ChangedDate] >= @today - 30)");
        return q.toString();
    }

    private static String quoted(java.util.Collection<String> values) {
        return values.stream().map(v -> "'" + v.replace("'", "''") + "'").collect(java.util.stream.Collectors.joining(", "));
    }
}
