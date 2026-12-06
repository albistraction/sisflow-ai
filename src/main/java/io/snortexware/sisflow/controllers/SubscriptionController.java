package io.snortexware.sisflow.controllers;
import io.snortexware.sisflow.repositories.TicketRepository;
import io.snortexware.sisflow.security.TenantContext;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;

@RestController @RequestMapping("/work-items/{ticketId}/subscription") @RequiredArgsConstructor
public class SubscriptionController {
    private final TicketRepository tickets; private final TenantContext tenant; private final JdbcTemplate jdbc;
    @GetMapping public Map<String, Boolean> status(@PathVariable UUID ticketId) { verify(ticketId); Integer count = jdbc.queryForObject("SELECT count(*) FROM work_item_subscribers WHERE ticket_id=? AND user_id=?", Integer.class, ticketId, tenant.getCurrentUser()); return Map.of("subscribed", count != null && count > 0); }
    @PutMapping @Transactional public ResponseEntity<Void> subscribe(@PathVariable UUID ticketId) { verify(ticketId); jdbc.update("INSERT INTO work_item_subscribers(ticket_id,user_id) VALUES (?,?) ON CONFLICT DO NOTHING", ticketId, tenant.getCurrentUser()); return ResponseEntity.noContent().build(); }
    @DeleteMapping @Transactional public ResponseEntity<Void> unsubscribe(@PathVariable UUID ticketId) { verify(ticketId); jdbc.update("DELETE FROM work_item_subscribers WHERE ticket_id=? AND user_id=?", ticketId, tenant.getCurrentUser()); return ResponseEntity.noContent().build(); }
    private void verify(UUID id) { tickets.findByIdAndTenantId(id, tenant.getCurrentTenant()).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND)); }
}
