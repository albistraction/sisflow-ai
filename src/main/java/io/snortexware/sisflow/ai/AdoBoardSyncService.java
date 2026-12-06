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
    private static final int MAX_QUERY_ITEMS = 500;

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
            String query = firstNonBlank(c.getSyncQuery(), c.getDefaultQuery(), AdoConnectionService.DEFAULT_QUERY);
            List<Long> ids = new ArrayList<>(client.queryIds(c, query, MAX_QUERY_ITEMS));
            for (Ticket t : tickets.findByExternalConnectionId(c.getId())) {
                try { ids.add(Long.parseLong(t.getExternalId())); } catch (NumberFormatException ignored) { /* skip */ }
            }
            List<AdoClient.SyncItem> items = ids.isEmpty() ? List.of() : client.syncItems(c, ids);
            SyncResult result = tx.execute(s -> apply(c, items));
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
        Map<String, Optional<UserProfile>> byEmail = new HashMap<>();
        int created = 0, updated = 0;
        OffsetDateTime now = OffsetDateTime.now();
        for (AdoClient.SyncItem item : items) {
            String externalId = String.valueOf(item.id());
            Ticket t = tickets.findByExternalConnectionIdAndExternalId(c.getId(), externalId).orElse(null);
            boolean isNew = t == null;
            if (isNew) {
                if (isTerminal(c, item)) continue; // do not import items that are already closed
                t = Ticket.builder()
                        .code(jdbc.queryForObject("SELECT nextval('ticket_code_seq')", Long.class))
                        .customer(customer).sla(sla).createdBy(owner).project(project).team(project.getDefaultTeam())
                        .externalSource(SOURCE).externalId(externalId).externalConnectionId(c.getId())
                        .createdAt(now).build();
            }
            t.setExternalSyncing(true);
            t.setTitle(truncate(Objects.requireNonNullElse(item.title(), "ADO #" + item.id()), 255));
            t.setDescription(AdoClient.htmlToText(item.description()));
            if (item.acceptanceCriteria() != null) t.setAcceptanceCriteria(AdoClient.htmlToText(item.acceptanceCriteria()));
            if (item.reproSteps() != null) t.setReproductionSteps(AdoClient.htmlToText(item.reproSteps()));
            t.setWorkItemKind(kind(item.type()));
            t.setType("Bug".equalsIgnoreCase(item.type()) ? Ticket.TicketType.bug : Ticket.TicketType.improvement);
            t.setPriority(priority(item.priority()));
            if (item.storyPoints() != null) t.setStoryPoints((int) Math.round(item.storyPoints()));
            t.setExternalUrl(item.url());
            if (item.assignedToEmail() != null) {
                Optional<UserProfile> who = byEmail.computeIfAbsent(item.assignedToEmail().toLowerCase(Locale.ROOT),
                        e -> users.findByEmail(e).filter(u -> u.getTenant() != null && tenantId.equals(u.getTenant().getId())));
                t.setAssignedTo(who.orElse(null));
            } else if (item.assignedToName() == null) {
                t.setAssignedTo(null);
            }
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
            tickets.save(t);
            if (isNew) created++; else updated++;
        }
        return new SyncResult(created, updated, items.size());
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
