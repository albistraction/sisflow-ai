package io.snortexware.sisflow.controllers;
import io.snortexware.sisflow.entities.Ticket;
import io.snortexware.sisflow.repositories.TicketRepository;
import io.snortexware.sisflow.security.TenantContext;
import io.snortexware.sisflow.services.AuthorizationService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.web.bind.annotation.*;
import java.util.*;

@RestController @RequestMapping("/search") @RequiredArgsConstructor
public class SearchController {
    private final TicketRepository tickets; private final TenantContext tenant; private final AuthorizationService authorization;
    public record SearchResult(UUID id, Long code, String title, String status, String statusColor, String priority, String type, String assignee, String project, String dueDate) {}
    @GetMapping public List<SearchResult> search(@RequestParam String q, @RequestParam(defaultValue = "20") int limit) {
        if (q == null || q.trim().length() < 2) return List.of();
        UUID userId = tenant.getCurrentUser();
        UUID visibilityUserId = authorization.isDeveloperOrAbove(userId) ? null : userId;
        return tickets.search(tenant.getCurrentTenant(), visibilityUserId, q.trim(), PageRequest.of(0, Math.min(Math.max(limit, 1), 50))).stream().map(this::result).toList();
    }
    private SearchResult result(Ticket t) { return new SearchResult(t.getId(), t.getCode(), t.getTitle(), t.getStatus() == null ? null : t.getStatus().getName(), t.getStatus() == null ? null : t.getStatus().getColor(), t.getPriority().name(), t.getType().name(), t.getAssignedTo() == null ? null : t.getAssignedTo().getName(), t.getProject() == null ? null : t.getProject().getName(), t.getDueDate() == null ? null : t.getDueDate().toString()); }
}
