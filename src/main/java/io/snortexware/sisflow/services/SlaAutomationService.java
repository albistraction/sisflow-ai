package io.snortexware.sisflow.services;

import io.snortexware.sisflow.entities.Notification;
import io.snortexware.sisflow.entities.Ticket;
import io.snortexware.sisflow.repositories.TicketRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

/** Escalates at-risk support work once, safely across multiple application replicas. */
@Service
@RequiredArgsConstructor
public class SlaAutomationService {
    private final JdbcTemplate jdbc;
    private final TicketRepository tickets;
    private final NotificationService notifications;

    @Scheduled(fixedDelayString = "${sla.automation.interval-ms:60000}")
    @Transactional
    public void escalateAtRiskItems() {
        Boolean leader = jdbc.queryForObject("SELECT pg_try_advisory_xact_lock(73651001)", Boolean.class);
        if (!Boolean.TRUE.equals(leader)) return;
        List<UUID> ids = jdbc.queryForList("""
            UPDATE tickets t SET escalated_at=now(),updated_at=now()
            FROM slas sl
            WHERE t.sla_id=sl.id AND t.archived_at IS NULL AND t.escalated_at IS NULL
              AND coalesce((SELECT st.is_closed FROM ticket_statuses st WHERE st.id=t.status_id),false)=false AND t.sla_paused_at IS NULL
              AND extract(epoch FROM (now()-t.created_at))/60 >=
                  (sl.resolution_minutes * sl.auto_escalate_percent / 100.0) + t.sla_paused_minutes
            RETURNING t.id
            """, UUID.class);
        for (UUID id : ids) tickets.findById(id).ifPresent(this::notifyMaintainers);
    }

    private void notifyMaintainers(Ticket ticket) {
        String title = "SLA em risco · SF-" + ticket.getCode();
        if (ticket.getAssignedTo() != null) notifications.subscribe(ticket, ticket.getAssignedTo());
        if (ticket.getTeam() != null) {
            List<UUID> maintainers = jdbc.queryForList("SELECT user_id FROM team_members WHERE team_id=? AND role IN ('LEAD','MAINTAINER','SUPPORT')", UUID.class, ticket.getTeam().getId());
            for (UUID userId : maintainers) jdbc.update("INSERT INTO work_item_subscribers(ticket_id,user_id) VALUES (?,?) ON CONFLICT DO NOTHING", ticket.getId(), userId);
        }
        notifications.notifySubscribers(ticket, null, Notification.Type.DUE_SOON, title, ticket.getTitle());
    }
}
