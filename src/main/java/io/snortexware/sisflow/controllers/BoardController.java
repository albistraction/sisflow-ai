package io.snortexware.sisflow.controllers;

import io.snortexware.sisflow.dto.MoveWorkItemRequest;
import io.snortexware.sisflow.entities.*;
import io.snortexware.sisflow.repositories.*;
import io.snortexware.sisflow.security.TenantContext;
import io.snortexware.sisflow.services.NotificationService;
import io.snortexware.sisflow.entities.Notification;
import io.snortexware.sisflow.services.AuthorizationService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.UUID;

@RestController
@RequestMapping("/board")
@RequiredArgsConstructor
public class BoardController {
    private final TicketRepository tickets;
    private final TicketStatusConfigRepository statuses;
    private final SprintRepository sprints;
    private final TenantContext tenant;
    private final NotificationService notificationService;
    private final UserProfileRepository profiles;
    private final AuthorizationService authorization;

    @PutMapping("/items/{id}/move")
    @Transactional
    public Ticket move(@PathVariable UUID id, @Valid @RequestBody MoveWorkItemRequest request) {
        UUID tenantId = tenant.getCurrentTenant();
        Ticket ticket = tickets.findByIdAndTenantId(id, tenantId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Work item not found"));
        authorization.validateCanUpdateTicket(tenant.getCurrentUser(), ticket);
        TicketStatusConfig status = statuses.findByIdAndTenantId(request.getStatusId(), tenantId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Status not found"));
        UUID teamId = ticket.getTeam() == null ? null : ticket.getTeam().getId();
        if (status.getTeam() != null && !status.getTeam().getId().equals(teamId))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This status belongs to another team workflow");
        if (!status.getId().equals(ticket.getStatus() == null ? null : ticket.getStatus().getId()) && status.getWipLimit() != null
                && tickets.countInStatusAndTeam(tenantId, status.getId(), teamId) >= status.getWipLimit()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "WIP limit reached for " + status.getName());
        }
        Sprint sprint = request.getSprintId() == null ? null : sprints.findByIdAndTenantId(request.getSprintId(), tenantId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Sprint not found"));
        if (sprint != null && sprint.getTeam() != null && !sprint.getTeam().getId().equals(teamId))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Sprint belongs to another team");
        TicketStatusConfig previous = ticket.getStatus();
        boolean wasPaused = previous != null && Boolean.TRUE.equals(previous.getPauseSla());
        boolean nowPaused = Boolean.TRUE.equals(status.getPauseSla());
        if (!wasPaused && nowPaused) ticket.setSlaPausedAt(OffsetDateTime.now());
        if (wasPaused && !nowPaused && ticket.getSlaPausedAt() != null) {
            long accumulated = ticket.getSlaPausedMinutes() == null ? 0 : ticket.getSlaPausedMinutes();
            ticket.setSlaPausedMinutes(accumulated + Duration.between(ticket.getSlaPausedAt(), OffsetDateTime.now()).toMinutes());
            ticket.setSlaPausedAt(null);
        }
        ticket.setStatus(status);
        ticket.setSprint(sprint);
        ticket.setBoardOrder(request.getBoardOrder() == null ? BigDecimal.valueOf(1000) : request.getBoardOrder());
        Ticket saved = tickets.save(ticket);
        if (previous == null || !previous.getId().equals(status.getId())) {
            UserProfile actor = profiles.findByIdAndTenant_Id(tenant.getCurrentUser(), tenantId).orElse(null);
            notificationService.notifySubscribers(saved, actor, Notification.Type.STATUS_CHANGED,
                    "SF-" + saved.getCode() + " moved to " + status.getName(), saved.getTitle());
        }
        return saved;
    }
}
