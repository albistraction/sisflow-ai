package io.snortexware.sisflow.ai;

import io.snortexware.sisflow.entities.Ticket;
import io.snortexware.sisflow.repositories.TicketRepository;
import io.snortexware.sisflow.services.AuthorizationService;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/** Field editing of SisFlow items linked to Azure DevOps: changes are written to ADO, then pulled back. */
@Service
public class AdoItemService {
    /** Rich-text fields: SisFlow edits them in Markdown. */
    static final Set<String> RICH = Set.of("System.Description", "Microsoft.VSTS.Common.AcceptanceCriteria", "Microsoft.VSTS.TCM.ReproSteps");

    private final TicketRepository tickets;
    private final AdoConnectionService connections;
    private final AdoClient client;
    private final AdoBoardSyncService sync;
    private final AuthorizationService authorization;
    private final JdbcTemplate jdbc;
    private final Map<String, Cached> defsCache = new ConcurrentHashMap<>();

    private record Cached(List<AdoClient.FieldDef> defs, long at) {}
    public record Person(String name, String email) {}
    private record Linked(Ticket ticket, AdoConnection connection, long workItemId) {}

    public AdoItemService(TicketRepository tickets, AdoConnectionService connections, AdoClient client, AdoBoardSyncService sync,
                          AuthorizationService authorization, JdbcTemplate jdbc) {
        this.tickets = tickets;
        this.connections = connections;
        this.client = client;
        this.sync = sync;
        this.authorization = authorization;
        this.jdbc = jdbc;
    }

    /** True when the ticket mirrors an Azure DevOps work item. */
    public static boolean isLinked(Ticket t) {
        return AdoBoardSyncService.SOURCE.equals(t.getExternalSource()) && t.getExternalConnectionId() != null
                && t.getExternalId() != null && t.getExternalId().matches("[0-9]{1,18}");
    }

    /**
     * Writes a comment made in SisFlow to the linked work item's discussion. Azure shows the connection's token owner as
     * the author, so the text starts with who wrote it. Throws when Azure refuses: the caller decides what to do.
     */
    public void mirrorComment(UUID tenantId, Ticket ticket, String authorName, String message) {
        if (!isLinked(ticket) || message == null || message.isBlank()) return;
        AdoConnection connection = connections.get(tenantId, ticket.getExternalConnectionId());
        String author = authorName == null || authorName.isBlank() ? "SisFlow" : authorName.replaceAll("[^\\p{L}\\p{N} .'-]", "");
        client.addComment(connection, Long.parseLong(ticket.getExternalId()), "**" + author + "** (via SisFlow):\n\n" + message);
    }

    private Linked linked(UUID tenantId, UUID ticketId) {
        Ticket t = tickets.findByIdAndTenantId(ticketId, tenantId).orElseThrow(() -> AiException.notFound("TICKET"));
        if (!AdoBoardSyncService.SOURCE.equals(t.getExternalSource()) || t.getExternalConnectionId() == null)
            throw AiException.badRequest("TICKET_NOT_LINKED_TO_ADO");
        long id;
        try { id = Long.parseLong(t.getExternalId()); } catch (NumberFormatException e) { throw AiException.badRequest("TICKET_NOT_LINKED_TO_ADO"); }
        return new Linked(t, connections.get(tenantId, t.getExternalConnectionId()), id);
    }

    public List<AdoClient.FieldDef> fieldDefs(UUID tenantId, UUID userId, UUID ticketId) {
        Linked l = linked(tenantId, ticketId);
        authorization.validateCanViewTicket(userId, l.ticket());
        return defs(l.connection(), l.ticket().getExternalType());
    }

    private List<AdoClient.FieldDef> defs(AdoConnection c, String type) {
        if (type == null) return List.of();
        String key = c.getId() + "|" + type.toLowerCase(Locale.ROOT);
        Cached cached = defsCache.get(key);
        if (cached != null && java.lang.System.currentTimeMillis() - cached.at() < 30 * 60_000) return cached.defs();
        try {
            List<AdoClient.FieldDef> defs = client.fieldDefs(c, type);
            defsCache.put(key, new Cached(defs, java.lang.System.currentTimeMillis()));
            return defs;
        } catch (AdoClient.AdoException e) {
            throw new AiException(HttpStatus.BAD_GATEWAY, e.getMessage().split(":")[0]);
        }
    }

    /** People already seen as assignees on this connection's items (ADO identities). */
    public List<Person> people(UUID tenantId, UUID userId, UUID ticketId) {
        Linked l = linked(tenantId, ticketId);
        authorization.validateCanViewTicket(userId, l.ticket());
        return jdbc.query("""
                SELECT t.external_assignee_name, MAX(t.external_assignee_email) AS email
                FROM tickets t JOIN customers c ON c.id = t.customer_id
                WHERE c.tenant_id = ? AND t.external_connection_id = ? AND t.external_assignee_name IS NOT NULL
                GROUP BY t.external_assignee_name ORDER BY t.external_assignee_name LIMIT 300""",
                (rs, i) -> new Person(rs.getString(1), rs.getString(2)), tenantId, l.connection().getId());
    }

    /** Writes fields to the ADO item (rich text in Markdown is converted to the field's ADO format), then pulls it back. */
    public Ticket update(UUID tenantId, UUID userId, UUID ticketId, Map<String, Object> fields) {
        Linked l = linked(tenantId, ticketId);
        authorization.validateCanUpdateTicket(userId, l.ticket());
        if (fields == null || fields.isEmpty()) return l.ticket();
        if (fields.size() > 50) throw AiException.badRequest("TOO_MANY_FIELDS");
        Map<String, AdoClient.FieldDef> byRef = new HashMap<>();
        for (AdoClient.FieldDef d : defs(l.connection(), l.ticket().getExternalType())) byRef.put(d.referenceName(), d);
        Set<String> markdownFields = markdownFields(l.connection(), l.workItemId());
        List<AdoClient.FieldChange> changes = new ArrayList<>();
        for (Map.Entry<String, Object> e : fields.entrySet()) {
            String ref = e.getKey();
            AdoClient.FieldDef def = byRef.get(ref);
            if (def == null || !ref.matches("[A-Za-z0-9_.]{1,200}")) throw AiException.badRequest("ADO_FIELD_UNKNOWN: " + ref);
            if (def.readOnly()) throw AiException.badRequest("ADO_FIELD_READ_ONLY: " + ref);
            Object value = e.getValue();
            if (value instanceof String str && str.length() > 100_000) throw AiException.badRequest("ADO_FIELD_TOO_LONG: " + ref);
            boolean rich = RICH.contains(ref) || "html".equalsIgnoreCase(def.type());
            if (rich && markdownFields.contains(ref)) changes.add(new AdoClient.FieldChange(ref, value, true));
            else if (rich) changes.add(new AdoClient.FieldChange(ref, AdoFormat.markdownToHtml(value == null ? "" : value.toString()), false));
            else changes.add(new AdoClient.FieldChange(ref, value, false));
        }
        try {
            client.updateFields(l.connection(), l.workItemId(), changes);
            sync.refreshItem(l.connection(), l.workItemId());
        } catch (AdoClient.AdoException e) {
            throw new AiException(HttpStatus.BAD_GATEWAY, e.getMessage().length() > 300 ? e.getMessage().substring(0, 300) : e.getMessage());
        }
        return tickets.findByIdAndTenantId(ticketId, tenantId).orElseThrow(() -> AiException.notFound("TICKET"));
    }

    /** States of the item's ADO type, in workflow order. */
    public List<AdoClient.StateInfo> states(UUID tenantId, UUID userId, UUID ticketId) {
        Linked l = linked(tenantId, ticketId);
        authorization.validateCanViewTicket(userId, l.ticket());
        try { return client.states(l.connection(), l.ticket().getExternalType()); }
        catch (AdoClient.AdoException e) { throw new AiException(HttpStatus.BAD_GATEWAY, e.getMessage().split(":")[0]); }
    }

    private final Map<String, CachedLayout> layoutCache = new ConcurrentHashMap<>();
    private record CachedLayout(com.fasterxml.jackson.databind.JsonNode layout, long at) {}

    /** The ADO form of the item's type (pages, groups, controls), so SisFlow shows the same fields in the same groups. */
    public com.fasterxml.jackson.databind.JsonNode layout(UUID tenantId, UUID userId, UUID ticketId) {
        Linked l = linked(tenantId, ticketId);
        authorization.validateCanViewTicket(userId, l.ticket());
        String type = l.ticket().getExternalType();
        if (type == null) return null;
        String key = l.connection().getId() + "|" + type.toLowerCase(Locale.ROOT);
        CachedLayout cached = layoutCache.get(key);
        if (cached != null && java.lang.System.currentTimeMillis() - cached.at() < 30 * 60_000) return cached.layout();
        try {
            com.fasterxml.jackson.databind.JsonNode layout = client.formLayout(l.connection(), type);
            layoutCache.put(key, new CachedLayout(layout, java.lang.System.currentTimeMillis()));
            return layout;
        } catch (AdoClient.AdoException e) {
            return null; // token without process access: the form falls back to listing the fields
        }
    }

    /** Moves the card on the mirrored board: writes the board's own column / done / lane fields, as the ADO board does. */
    public Ticket move(UUID tenantId, UUID userId, UUID ticketId, AiDtos.AdoMoveRequest req) {
        Linked l = linked(tenantId, ticketId);
        authorization.validateCanUpdateTicket(userId, l.ticket());
        com.fasterxml.jackson.databind.JsonNode def = connections.board(l.connection(), false);
        if (def == null) throw AiException.badRequest("ADO_BOARD_NOT_CONFIGURED");
        com.fasterxml.jackson.databind.JsonNode board = def.path("board");
        com.fasterxml.jackson.databind.JsonNode column = null;
        for (com.fasterxml.jackson.databind.JsonNode col : board.path("columns")) if (col.path("name").asText().equals(req.column())) column = col;
        if (column == null) throw AiException.badRequest("ADO_BOARD_COLUMN_UNKNOWN");
        if (!column.path("stateMappings").has(String.valueOf(l.ticket().getExternalType()))) throw AiException.badRequest("ADO_BOARD_COLUMN_NOT_FOR_TYPE");
        String columnField = board.path("fields").path("columnField").path("referenceName").asText("");
        String doneField = board.path("fields").path("doneField").path("referenceName").asText("");
        String rowField = board.path("fields").path("rowField").path("referenceName").asText("");
        if (!columnField.matches("[A-Za-z0-9_.]+")) throw AiException.badRequest("ADO_BOARD_NOT_CONFIGURED");
        List<AdoClient.FieldChange> changes = new ArrayList<>();
        changes.add(new AdoClient.FieldChange(columnField, req.column(), false));
        if (column.path("isSplit").asBoolean() && doneField.matches("[A-Za-z0-9_.]+"))
            changes.add(new AdoClient.FieldChange(doneField, Boolean.TRUE.equals(req.done()), false));
        if (req.lane() != null && rowField.matches("[A-Za-z0-9_.]+")) {
            boolean known = false;
            for (com.fasterxml.jackson.databind.JsonNode row : board.path("rows")) if (row.path("name").asText("").equals(req.lane())) known = true;
            if (!known) throw AiException.badRequest("ADO_BOARD_LANE_UNKNOWN");
            changes.add(new AdoClient.FieldChange(rowField, req.lane(), false));
        }
        try {
            client.updateFields(l.connection(), l.workItemId(), changes);
            sync.refreshItem(l.connection(), l.workItemId());
        } catch (AdoClient.AdoException e) {
            throw new AiException(HttpStatus.BAD_GATEWAY, e.getMessage().length() > 300 ? e.getMessage().substring(0, 300) : e.getMessage());
        }
        return tickets.findByIdAndTenantId(ticketId, tenantId).orElseThrow(() -> AiException.notFound("TICKET"));
    }

    private Set<String> markdownFields(AdoConnection c, long id) {
        Set<String> out = new HashSet<>();
        for (AdoClient.SyncItem item : client.syncItems(c, List.of(id)))
            if (item.formats() != null) item.formats().fields().forEachRemaining(e -> {
                if ("markdown".equalsIgnoreCase(e.getValue().asText())) out.add(e.getKey());
            });
        return out;
    }
}
