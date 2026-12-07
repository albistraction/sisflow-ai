package io.snortexware.sisflow.ai;

import io.snortexware.sisflow.entities.*;
import io.snortexware.sisflow.repositories.*;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.time.OffsetDateTime;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Two-way sync between Azure DevOps and the SisFlow board.
 *
 * Pull (every 2 min, or on demand): work items matched by the connection's sync query, plus every item already linked,
 * are created/updated as SisFlow items in the connection's project. The SisFlow status only follows ADO when the ADO
 * state actually changed since the last sync, so a local move is never undone by a stale pull.
 *
 * Push: moving a linked item to another status sets the matching ADO state (same name, else the same category:
 * Proposed / InProgress / Completed / Removed).
 */
@Service
public class AdoBoardSyncService {
    private static final Logger log = LoggerFactory.getLogger(AdoBoardSyncService.class);
    static final String SOURCE = "ADO";
    private static final int MAX_QUERY_ITEMS = 1000;
    private static final ObjectMapper JSON = new ObjectMapper();

    private final AdoConnectionRepository connections;
    private final AdoConnectionService connectionService;
    private final AdoClient client;
    private final TicketRepository tickets;
    private final TicketStatusConfigRepository statuses;
    private final ProjectRepository projects;
    private final CustomerRepository customers;
    private final SlaRepository slas;
    private final UserProfileRepository users;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final ExecutorService pushExecutor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "ado-push");
        t.setDaemon(true);
        return t;
    });
    private final Map<String, CachedStates> stateCache = new ConcurrentHashMap<>();

    private record CachedStates(List<AdoClient.StateInfo> states, long at) {}
    public record SyncResult(int created, int updated, int seen) {}

    public AdoBoardSyncService(AdoConnectionRepository connections, AdoConnectionService connectionService, AdoClient client,
                               TicketRepository tickets, TicketStatusConfigRepository statuses, ProjectRepository projects,
                               CustomerRepository customers, SlaRepository slas, UserProfileRepository users, JdbcTemplate jdbc,
                               PlatformTransactionManager txManager) {
        this.connections = connections;
        this.connectionService = connectionService;
        this.client = client;
        this.tickets = tickets;
        this.statuses = statuses;
        this.projects = projects;
        this.customers = customers;
        this.slas = slas;
        this.users = users;
        this.jdbc = jdbc;
        this.tx = new TransactionTemplate(txManager);
    }

    @PreDestroy
    void stop() { pushExecutor.shutdown(); }

    // ── Pull ─────────────────────────────────────────────────────────────────

    @Scheduled(initialDelayString = "${ado.sync.initial-delay-ms:60000}", fixedDelayString = "${ado.sync.interval-ms:120000}")
    public void syncAll() {
        for (AdoConnection c : connections.findAll()) {
            if (!c.isSyncEnabled() || !c.isEnabled() || c.getProjectId() == null) continue;
            try { sync(c.getTenantId(), c.getId()); } catch (Exception e) { log.warn("ADO sync {} failed: {}", c.getId(), e.getMessage()); }
        }
    }

    /** Runs one sync of a connection now; failures are stored on the connection (and rethrown). */
    public SyncResult sync(UUID tenantId, UUID connectionId) {
        AdoConnection c = connectionService.get(tenantId, connectionId);
        if (c.getProjectId() == null) throw AiException.badRequest("ADO_SYNC_PROJECT_REQUIRED");
        try {
            // An explicit sync query wins; else the items of the mirrored ADO board; else the connection's default query.
            String boardQuery = c.getBoardTeam() == null ? null : AdoConnectionService.boardQuery(connectionService.board(c, false));
            String query = firstNonBlank(c.getSyncQuery(), boardQuery, c.getDefaultQuery(), AdoConnectionService.DEFAULT_QUERY);
            List<Long> ids = new ArrayList<>(client.queryIds(c, query, MAX_QUERY_ITEMS));
            for (Ticket t : tickets.findByExternalConnectionId(c.getId())) {
                try { ids.add(Long.parseLong(t.getExternalId())); } catch (NumberFormatException ignored) { /* skip */ }
            }
            // Only items that changed in ADO since they were last stored are fetched in full.
            Map<Long, String> stored = new HashMap<>();
            jdbc.query("SELECT external_id, external_fields::jsonb ->> 'System.ChangedDate' FROM tickets WHERE external_connection_id = ? AND external_fields IS NOT NULL",
                    rs -> { try { stored.put(Long.parseLong(rs.getString(1)), rs.getString(2)); } catch (NumberFormatException ignored) { /* skip */ } }, c.getId());
            Map<Long, String> current = ids.isEmpty() ? Map.of() : client.changedDates(c, ids);
            List<Long> changed = current.entrySet().stream().filter(e -> !e.getValue().equals(stored.get(e.getKey()))).map(Map.Entry::getKey).toList();
            List<AdoClient.SyncItem> items = new ArrayList<>(changed.isEmpty() ? List.of() : client.syncItems(c, changed));
            addAncestors(c, items, stored.keySet());
            SyncResult applied = tx.execute(s -> apply(c, items));
            SyncResult result = new SyncResult(applied.created(), applied.updated(), current.size());
            markSynced(c.getId(), null, result);
            return result;
        } catch (AdoClient.AdoException e) {
            markSynced(c.getId(), e.getMessage().split(":")[0], null);
            throw new AiException(org.springframework.http.HttpStatus.BAD_GATEWAY, e.getMessage().split(":")[0]);
        } catch (RuntimeException e) {
            markSynced(c.getId(), "ADO_SYNC_FAILED: " + Objects.requireNonNullElse(e.getMessage(), e.getClass().getSimpleName()), null);
            throw e;
        }
    }

    /** Pulls one item again (after an edit made from SisFlow). */
    void refreshItem(AdoConnection c, long workItemId) {
        List<AdoClient.SyncItem> items = client.syncItems(c, List.of(workItemId));
        if (!items.isEmpty()) tx.executeWithoutResult(s -> apply(c, items));
    }

    private void markSynced(UUID connectionId, String error, SyncResult result) {
        tx.executeWithoutResult(s -> connections.findById(connectionId).ifPresent(c -> {
            c.setLastSyncedAt(OffsetDateTime.now());
            c.setSyncError(error == null ? null : error.substring(0, Math.min(1000, error.length())));
            if (result != null) c.setSyncStats(result.seen() + " itens · " + result.created() + " novos · " + result.updated() + " atualizados");
            connections.save(c);
        }));
    }

    private SyncResult apply(AdoConnection c, List<AdoClient.SyncItem> items) {
        UUID tenantId = c.getTenantId();
        Project project = projects.findByIdAndTenantId(c.getProjectId(), tenantId).orElseThrow(() -> AiException.notFound("PROJECT"));
        List<TicketStatusConfig> flow = statuses.findByTenantIdOrderBySortOrder(tenantId);
        if (flow.isEmpty()) throw AiException.conflict("ADO_SYNC_NO_STATUSES");
        Customer customer = customers.findByTenant_Id(tenantId).stream().findFirst().orElseThrow(() -> AiException.conflict("ADO_SYNC_NO_CUSTOMER"));
        Sla sla = slas.findByTenant_Id(tenantId).stream().findFirst().orElseThrow(() -> AiException.conflict("ADO_SYNC_NO_SLA"));
        UserProfile owner = (c.getSyncUserId() == null ? Optional.<UserProfile>empty() : users.findByIdAndTenant_Id(c.getSyncUserId(), tenantId))
                .or(() -> users.findByTenant_Id(tenantId).stream().filter(u -> u.getType() != UserProfile.UserType.end_user).findFirst())
                .orElseThrow(() -> AiException.conflict("ADO_SYNC_NO_USER"));
        Map<String, UserProfile> byEmail = new HashMap<>(), byName = new HashMap<>();
        for (UserProfile u : users.findByTenant_Id(tenantId)) {
            if (u.getType() == UserProfile.UserType.end_user) continue;
            if (u.getEmail() != null) byEmail.putIfAbsent(u.getEmail().toLowerCase(Locale.ROOT), u);
            if (u.getName() != null) byName.putIfAbsent(normalizeName(u.getName()), u);
        }
        Map<AdoClient.SyncItem, Ticket> saved = new LinkedHashMap<>();
        int created = 0, updated = 0;
        OffsetDateTime now = OffsetDateTime.now();
        for (AdoClient.SyncItem item : items) {
            String externalId = String.valueOf(item.id());
            Ticket t = tickets.findByExternalConnectionIdAndExternalId(c.getId(), externalId).orElse(null);
            boolean isNew = t == null;
            if (isNew) {
                // without a mirrored board, closed items are not imported; a mirrored board shows them in its last column
                if (c.getBoardTeam() == null && isTerminal(c, item)) continue;
                t = Ticket.builder()
                        .code(jdbc.queryForObject("SELECT nextval('ticket_code_seq')", Long.class))
                        .customer(customer).sla(sla).createdBy(owner).project(project).team(project.getDefaultTeam())
                        .externalSource(SOURCE).externalId(externalId).externalConnectionId(c.getId())
                        .createdAt(now).build();
            }
            t.setExternalSyncing(true);
            t.setTitle(truncate(Objects.requireNonNullElse(item.title(), "ADO #" + item.id()), 255));
            t.setDescription(rich(item, "System.Description", item.description()));
            t.setAcceptanceCriteria(item.acceptanceCriteria() == null ? null : rich(item, "Microsoft.VSTS.Common.AcceptanceCriteria", item.acceptanceCriteria()));
            t.setReproductionSteps(item.reproSteps() == null ? null : rich(item, "Microsoft.VSTS.TCM.ReproSteps", item.reproSteps()));
            t.setExternalType(item.type());
            t.setExternalFields(fieldsJson(item));
            t.setWorkItemKind(kind(item.type()));
            t.setType("Bug".equalsIgnoreCase(item.type()) ? Ticket.TicketType.bug : Ticket.TicketType.improvement);
            t.setPriority(priority(item.priority()));
            if (item.storyPoints() != null) t.setStoryPoints((int) Math.round(item.storyPoints()));
            t.setExternalUrl(item.url());
            // ADO identity → SisFlow user by e-mail, else by name; the ADO name is always kept for display.
            t.setExternalAssigneeName(item.assignedToName());
            t.setExternalAssigneeEmail(item.assignedToEmail());
            UserProfile who = null;
            if (item.assignedToEmail() != null) who = byEmail.get(item.assignedToEmail().toLowerCase(Locale.ROOT));
            if (who == null && item.assignedToName() != null) who = byName.get(normalizeName(item.assignedToName()));
            t.setAssignedTo(who);
            // Status follows ADO only when ADO's state changed (a local move not yet pushed must not be reverted).
            if (isNew || !Objects.equals(t.getExternalState(), item.state())) {
                TicketStatusConfig target = statusFor(c, item.type(), item.state(), flow);
                if (target != null) {
                    t.setStatus(target);
                    t.setClosedAt(target.isClosed() ? Objects.requireNonNullElse(t.getClosedAt(), now) : null);
                }
            }
            t.setExternalState(item.state());
            t.setExternalSyncedAt(now);
            saved.put(item, tickets.save(t));
            if (isNew) created++; else updated++;
        }
        linkRelations(c, saved);
        return new SyncResult(created, updated, items.size());
    }

    private static final int MAX_ANCESTOR_LEVELS = 4;
    private static final java.util.regex.Pattern HTML_LIKE = java.util.regex.Pattern.compile("<(div|p|br|span|ul|ol|li|b|strong|i|em|a|table|h[1-6]|img)[\\s>/]", java.util.regex.Pattern.CASE_INSENSITIVE);
    private static final Set<String> SKIPPED_FIELDS = Set.of("System.Description", "Microsoft.VSTS.Common.AcceptanceCriteria",
            "Microsoft.VSTS.TCM.ReproSteps", "System.History", "System.Watermark", "System.Rev", "System.AuthorizedAs",
            "System.PersonId", "System.RevisedDate", "System.AuthorizedDate", "System.NodeName",
            "System.AreaId", "System.IterationId", "System.CommentCount");

    /** Also brings the parents (Feature, Epic…) of the synced items, so the hierarchy exists in SisFlow. */
    private void addAncestors(AdoConnection c, List<AdoClient.SyncItem> items, Set<Long> alreadyStored) {
        Set<Long> known = new HashSet<>(alreadyStored);
        items.forEach(i -> known.add(i.id()));
        List<AdoClient.SyncItem> level = items;
        for (int depth = 0; depth < MAX_ANCESTOR_LEVELS && !level.isEmpty(); depth++) {
            Set<Long> parents = new LinkedHashSet<>();
            for (AdoClient.SyncItem i : level) { Long p = parentId(i); if (p != null && known.add(p)) parents.add(p); }
            if (parents.isEmpty()) break;
            level = client.syncItems(c, parents);
            items.addAll(level);
        }
    }

    static Long parentId(AdoClient.SyncItem item) {
        if (item.relations() == null) return null;
        for (JsonNode r : item.relations())
            if ("System.LinkTypes.Hierarchy-Reverse".equals(r.path("rel").asText())) return workItemId(r.path("url").asText());
        return null;
    }

    private static Long workItemId(String url) {
        int i = url.toLowerCase(Locale.ROOT).lastIndexOf("/workitems/");
        if (i < 0) return null;
        try { return Long.parseLong(url.substring(i + 11).replaceAll("[^0-9].*$", "")); } catch (NumberFormatException e) { return null; }
    }

    /** Rich text as Markdown: kept as is when ADO stores Markdown, converted when ADO stores HTML. */
    static String rich(AdoClient.SyncItem item, String field, String value) {
        if (value == null) return "";
        return item.isMarkdown(field) ? value : AdoFormat.htmlToMarkdown(value);
    }

    private String fieldsJson(AdoClient.SyncItem item) {
        ObjectNode out = JSON.createObjectNode();
        if (item.fields() == null) return out.toString();
        // the item's own rich text formats travel along, so the form knows how each field is kept in ADO
        if (item.formats() != null && item.formats().isObject()) out.set("__formats", item.formats());
        ObjectNode html = JSON.createObjectNode();
        item.fields().fields().forEachRemaining(e -> {
            JsonNode v = e.getValue();
            // rich text as ADO shows it (sanitized), next to the Markdown used for editing
            if (v.isTextual() && !"System.History".equals(e.getKey()) && !item.isMarkdown(e.getKey()) && HTML_LIKE.matcher(v.asText()).find())
                html.put(e.getKey(), AdoFormat.sanitizeHtml(v.asText()));
            if (SKIPPED_FIELDS.contains(e.getKey())) return;
            // identities become their display name; rich text stays as sent (HTML or Markdown)
            if (v.isObject() && v.has("displayName")) out.put(e.getKey(), v.path("displayName").asText());
            else if (v.isTextual() && !item.isMarkdown(e.getKey()) && HTML_LIKE.matcher(v.asText()).find()) out.put(e.getKey(), AdoFormat.htmlToMarkdown(v.asText()));
            else out.set(e.getKey(), v);
        });
        if (!html.isEmpty()) out.set("__html", html);
        return out.toString();
    }

    /** Second pass: parent link in SisFlow, plus the full list of ADO links with titles for the work item form. */
    private void linkRelations(AdoConnection c, Map<AdoClient.SyncItem, Ticket> saved) {
        Map<Long, Ticket> local = new HashMap<>();
        for (Ticket t : tickets.findByExternalConnectionId(c.getId())) {
            try { local.put(Long.parseLong(t.getExternalId()), t); } catch (NumberFormatException ignored) { /* skip */ }
        }
        Map<Long, AdoClient.ItemSummary> known = new HashMap<>();
        for (AdoClient.SyncItem i : saved.keySet())
            known.put(i.id(), new AdoClient.ItemSummary(i.id(), i.type(), i.title(), i.state(), i.assignedToName()));
        Set<Long> missing = new LinkedHashSet<>();
        for (AdoClient.SyncItem i : saved.keySet())
            if (i.relations() != null) for (JsonNode r : i.relations()) { Long id = workItemId(r.path("url").asText()); if (id != null && !known.containsKey(id)) missing.add(id); }
        if (!missing.isEmpty()) {
            try { known.putAll(client.summaries(c, missing)); } catch (AdoClient.AdoException e) { log.info("ADO sync: linked item titles unavailable: {}", e.getMessage()); }
        }
        for (Map.Entry<AdoClient.SyncItem, Ticket> e : saved.entrySet()) {
            AdoClient.SyncItem item = e.getKey();
            Ticket t = e.getValue();
            ArrayNode rels = JSON.createArrayNode();
            Long parent = null;
            if (item.relations() != null) for (JsonNode r : item.relations()) {
                String rel = r.path("rel").asText();
                String name = r.path("attributes").path("name").asText(rel);
                String url = r.path("url").asText();
                ObjectNode o = rels.addObject().put("rel", relKind(rel)).put("name", name);
                Long id = workItemId(url);
                if (id != null && rel.startsWith("System.LinkTypes") || id != null && rel.startsWith("Microsoft.VSTS")) {
                    if ("System.LinkTypes.Hierarchy-Reverse".equals(rel)) parent = id;
                    o.put("id", id).put("url", projectWebUrl(c) + "/_workitems/edit/" + id);
                    AdoClient.ItemSummary sum = known.get(id);
                    if (sum != null) o.put("title", sum.title()).put("type", sum.type()).put("state", sum.state()).put("assignedTo", sum.assignedTo());
                    Ticket lt = local.get(id);
                    if (lt != null) o.put("ticketId", lt.getId().toString());
                } else if ("ArtifactLink".equals(rel)) {
                    o.put("url", artifactUrl(c, url)).put("title", artifactTitle(url));
                } else {
                    o.put("url", url).put("title", r.path("attributes").path("comment").asText(url));
                }
            }
            t.setExternalRelations(rels.toString());
            Ticket localParent = parent == null ? null : local.get(parent);
            if (localParent != null && !localParent.getId().equals(t.getId())) t.setParent(localParent);
            else if (t.getParent() != null && SOURCE.equals(t.getParent().getExternalSource())) t.setParent(null);
            t.setExternalSyncing(true);
            tickets.save(t);
        }
    }

    private static String relKind(String rel) {
        return switch (rel) {
            case "System.LinkTypes.Hierarchy-Reverse" -> "parent";
            case "System.LinkTypes.Hierarchy-Forward" -> "child";
            case "System.LinkTypes.Related" -> "related";
            case "System.LinkTypes.Dependency-Reverse" -> "predecessor";
            case "System.LinkTypes.Dependency-Forward" -> "successor";
            case "System.LinkTypes.Duplicate-Forward" -> "duplicate";
            case "System.LinkTypes.Duplicate-Reverse" -> "duplicateOf";
            case "ArtifactLink" -> "artifact";
            case "Hyperlink" -> "hyperlink";
            case "AttachedFile" -> "attachment";
            default -> "other";
        };
    }

    private static String projectWebUrl(AdoConnection c) {
        return c.getOrganizationUrl() + "/" + java.net.URLEncoder.encode(c.getProjectName(), java.nio.charset.StandardCharsets.UTF_8).replace("+", "%20");
    }

    /** vstfs:///Git/PullRequestId/{project}%2F{repo}%2F{pr} (and Ref / Commit) → web URL. */
    static String artifactUrl(AdoConnection c, String vstfs) {
        String[] parts = vstfs.replace("vstfs:///", "").split("/", 3);
        if (parts.length < 3 || !"Git".equals(parts[0])) return projectWebUrl(c);
        String[] ids = java.net.URLDecoder.decode(parts[2], java.nio.charset.StandardCharsets.UTF_8).split("/", 3);
        if (ids.length < 3) return projectWebUrl(c);
        String repo = projectWebUrl(c) + "/_git/" + ids[1];
        return switch (parts[1]) {
            case "PullRequestId" -> repo + "/pullrequest/" + ids[2];
            case "Commit" -> repo + "/commit/" + ids[2];
            case "Ref" -> repo + "?version=" + java.net.URLEncoder.encode(ids[2], java.nio.charset.StandardCharsets.UTF_8);
            default -> repo;
        };
    }

    static String artifactTitle(String vstfs) {
        String[] parts = vstfs.replace("vstfs:///", "").split("/", 3);
        if (parts.length < 3) return vstfs;
        String[] ids = java.net.URLDecoder.decode(parts[2], java.nio.charset.StandardCharsets.UTF_8).split("/", 3);
        String last = ids[ids.length - 1];
        return switch (parts[1]) {
            case "PullRequestId" -> "Pull request " + last;
            case "Commit" -> "Commit " + last.substring(0, Math.min(8, last.length()));
            case "Ref" -> "Branch " + (last.startsWith("GB") ? last.substring(2) : last);
            default -> parts[1] + " " + last;
        };
    }

    private static String normalizeName(String name) {
        return java.text.Normalizer.normalize(name, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .replaceAll("\\s+", " ").trim().toLowerCase(Locale.ROOT);
    }

    private boolean isTerminal(AdoConnection c, AdoClient.SyncItem item) {
        String category = category(c, item.type(), item.state());
        return "Completed".equalsIgnoreCase(category) || "Removed".equalsIgnoreCase(category);
    }

    // ── Push ─────────────────────────────────────────────────────────────────

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onStatusChanged(TicketEvents.StatusChanged event) {
        pushExecutor.submit(() -> {
            try { push(event.ticketId()); } catch (Exception e) { log.warn("ADO push for ticket {} failed: {}", event.ticketId(), e.getMessage()); }
        });
    }

    void push(UUID ticketId) {
        record Target(AdoConnection c, long id, TicketStatusConfig status) {}
        Target target = tx.execute(s -> {
            Ticket t = tickets.findById(ticketId).orElse(null);
            if (t == null || t.getExternalConnectionId() == null || t.getStatus() == null || !SOURCE.equals(t.getExternalSource())) return null;
            AdoConnection c = connections.findById(t.getExternalConnectionId()).orElse(null);
            if (c == null || !c.isSyncEnabled() || !c.isEnabled()) return null;
            TicketStatusConfig status = t.getStatus();
            status.getName(); // initialize the lazy proxy inside the transaction
            return new Target(c, Long.parseLong(t.getExternalId()), status);
        });
        if (target == null) return;
        List<AdoClient.SyncItem> current = client.syncItems(target.c(), List.of(target.id()));
        if (current.isEmpty()) return;
        AdoClient.SyncItem item = current.get(0);
        List<TicketStatusConfig> flow = statuses.findByTenantIdOrderBySortOrder(target.c().getTenantId());
        TicketStatusConfig already = statusFor(target.c(), item.type(), item.state(), flow);
        String state;
        if (already != null && already.getId().equals(target.status().getId())) state = item.state();
        else {
            state = adoStateFor(target.c(), item.type(), target.status());
            if (state == null) { log.info("ADO push: no state of {} matches status {}", item.type(), target.status().getName()); return; }
            if (!state.equalsIgnoreCase(item.state())) client.setState(target.c(), target.id(), state);
        }
        String finalState = state;
        tx.executeWithoutResult(s -> tickets.findById(ticketId).ifPresent(t -> {
            t.setExternalSyncing(true);
            t.setExternalState(finalState);
            t.setExternalSyncedAt(OffsetDateTime.now());
            tickets.save(t);
        }));
    }

    // ── State mapping ────────────────────────────────────────────────────────

    private List<AdoClient.StateInfo> states(AdoConnection c, String type) {
        if (type == null) return List.of();
        String key = c.getId() + "|" + type.toLowerCase(Locale.ROOT);
        CachedStates cached = stateCache.get(key);
        if (cached != null && java.lang.System.currentTimeMillis() - cached.at() < 30 * 60_000) return cached.states();
        List<AdoClient.StateInfo> list;
        try { list = client.states(c, type); } catch (AdoClient.AdoException e) { list = List.of(); }
        stateCache.put(key, new CachedStates(list, java.lang.System.currentTimeMillis()));
        return list;
    }

    private String category(AdoConnection c, String type, String state) {
        if (state == null) return null;
        for (AdoClient.StateInfo s : states(c, type)) if (s.name().equalsIgnoreCase(state)) return s.category();
        return switch (state.toLowerCase(Locale.ROOT)) {
            case "new", "to do", "proposed", "approved" -> "Proposed";
            case "active", "doing", "committed", "in progress" -> "InProgress";
            case "resolved" -> "Resolved";
            case "closed", "done" -> "Completed";
            case "removed" -> "Removed";
            default -> "InProgress";
        };
    }

    /** ADO state → SisFlow status: same name, else by category. */
    TicketStatusConfig statusFor(AdoConnection c, String type, String state, List<TicketStatusConfig> flow) {
        if (state == null) return null;
        for (TicketStatusConfig s : flow) if (s.getTeam() == null && s.getName().equalsIgnoreCase(state)) return s;
        List<TicketStatusConfig> shared = flow.stream().filter(s -> s.getTeam() == null).toList();
        List<TicketStatusConfig> pool = shared.isEmpty() ? flow : shared;
        String category = category(c, type, state);
        return switch (category == null ? "" : category) {
            case "Proposed" -> pool.stream().filter(TicketStatusConfig::isDefault).findFirst()
                    .orElseGet(() -> first(pool, TicketStatusConfig.Category.BACKLOG, TicketStatusConfig.Category.UNSTARTED));
            case "Resolved" -> pool.stream().filter(s -> s.getCategory() == TicketStatusConfig.Category.STARTED
                    && s.getName().toLowerCase(Locale.ROOT).matches(".*(review|revis|resolv|test|valida).*")).findFirst()
                    .orElseGet(() -> first(pool, TicketStatusConfig.Category.STARTED));
            case "Completed" -> pool.stream().filter(s -> s.getCategory() == TicketStatusConfig.Category.COMPLETED).findFirst()
                    .orElseGet(() -> pool.stream().filter(TicketStatusConfig::isClosed).findFirst().orElse(null));
            case "Removed" -> Optional.ofNullable(first(pool, TicketStatusConfig.Category.CANCELED))
                    .orElseGet(() -> pool.stream().filter(TicketStatusConfig::isClosed).findFirst().orElse(null));
            default -> first(pool, TicketStatusConfig.Category.STARTED);
        };
    }

    /** SisFlow status → ADO state of the item's type: same name, else by category. */
    String adoStateFor(AdoConnection c, String type, TicketStatusConfig status) {
        List<AdoClient.StateInfo> list = states(c, type);
        for (AdoClient.StateInfo s : list) if (s.name().equalsIgnoreCase(status.getName())) return s.name();
        boolean review = status.getName().toLowerCase(Locale.ROOT).matches(".*(review|revis|resolv|test|valida).*");
        TicketStatusConfig.Category cat = status.getCategory() == null ? TicketStatusConfig.Category.STARTED : status.getCategory();
        List<String> wanted = switch (cat) {
            case BACKLOG, UNSTARTED -> List.of("Proposed");
            case STARTED -> review ? List.of("Resolved", "InProgress") : List.of("InProgress");
            case COMPLETED -> List.of("Completed");
            case CANCELED -> List.of("Removed", "Completed");
        };
        if (review && c.getReviewState() != null && list.stream().anyMatch(s -> s.name().equalsIgnoreCase(c.getReviewState()))) return c.getReviewState();
        if (cat == TicketStatusConfig.Category.STARTED && !review && c.getActiveState() != null
                && list.stream().anyMatch(s -> s.name().equalsIgnoreCase(c.getActiveState()))) return c.getActiveState();
        if (cat == TicketStatusConfig.Category.COMPLETED && c.getDoneState() != null
                && list.stream().anyMatch(s -> s.name().equalsIgnoreCase(c.getDoneState()))) return c.getDoneState();
        for (String w : wanted) for (AdoClient.StateInfo s : list) if (s.category().equalsIgnoreCase(w)) return s.name();
        return null;
    }

    private static TicketStatusConfig first(List<TicketStatusConfig> pool, TicketStatusConfig.Category... cats) {
        for (TicketStatusConfig.Category cat : cats)
            for (TicketStatusConfig s : pool) if (s.getCategory() == cat) return s;
        return null;
    }

    static Ticket.WorkItemKind kind(String type) {
        String t = type == null ? "" : type.toLowerCase(Locale.ROOT);
        if (t.contains("bug")) return Ticket.WorkItemKind.BUG;
        if (t.equals("epic")) return Ticket.WorkItemKind.EPIC;
        if (t.equals("feature")) return Ticket.WorkItemKind.FEATURE;
        if (t.contains("story") || t.contains("backlog item") || t.equals("requirement")) return Ticket.WorkItemKind.STORY;
        if (t.contains("incident") || t.equals("issue") || t.equals("impediment")) return Ticket.WorkItemKind.INCIDENT;
        if (t.contains("change")) return Ticket.WorkItemKind.CHANGE;
        return Ticket.WorkItemKind.TASK;
    }

    static Ticket.Priority priority(Integer p) {
        if (p == null) return Ticket.Priority.medium;
        return switch (p) {
            case 1 -> Ticket.Priority.high;
            case 2 -> Ticket.Priority.medium;
            default -> Ticket.Priority.low;
        };
    }

    private static String firstNonBlank(String... values) {
        for (String v : values) if (v != null && !v.isBlank()) return v;
        return null;
    }

    private static String truncate(String v, int max) { return v.length() <= max ? v : v.substring(0, max); }
}
