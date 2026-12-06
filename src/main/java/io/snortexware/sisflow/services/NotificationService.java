package io.snortexware.sisflow.services;

import io.snortexware.sisflow.entities.*;
import io.snortexware.sisflow.repositories.NotificationRepository;
import io.snortexware.sisflow.repositories.UserProfileRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

@Service @RequiredArgsConstructor
public class NotificationService {
    private final NotificationRepository notifications;
    private final JdbcTemplate jdbc;
    private final UserProfileRepository profiles;

    public void subscribe(Ticket ticket, UserProfile user) {
        if (ticket == null || user == null) return;
        jdbc.update("INSERT INTO work_item_subscribers(ticket_id,user_id) VALUES (?,?) ON CONFLICT DO NOTHING", ticket.getId(), user.getId());
    }

    @Transactional
    public void notifyUser(UserProfile recipient, UserProfile actor, Ticket ticket, Notification.Type type, String title, String body) {
        if (recipient == null || (actor != null && recipient.getId().equals(actor.getId()))) return;
        notifications.save(Notification.builder().tenant(ticket.getCustomer().getTenant()).user(recipient).actor(actor)
                .ticket(ticket).type(type).title(title).body(body).build());
    }

    @Transactional
    public void notifySubscribers(Ticket ticket, UserProfile actor, Notification.Type type, String title, String body) {
        List<UUID> ids = jdbc.queryForList("SELECT user_id FROM work_item_subscribers WHERE ticket_id = ?", UUID.class, ticket.getId());
        for (UUID id : ids) {
            if (actor != null && id.equals(actor.getId())) continue;
            profiles.findByIdAndTenant_Id(id, ticket.getCustomer().getTenant().getId())
                    .ifPresent(recipient -> notifyUser(recipient, actor, ticket, type, title, body));
        }
    }
}
