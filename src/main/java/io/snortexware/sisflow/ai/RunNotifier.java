package io.snortexware.sisflow.ai;

import io.snortexware.sisflow.entities.Notification;
import io.snortexware.sisflow.entities.Tenant;
import io.snortexware.sisflow.entities.Ticket;
import io.snortexware.sisflow.entities.UserProfile;
import io.snortexware.sisflow.repositories.NotificationRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/** Bell notifications about an AI run, for the person who started it. They open the run in the app. */
@Slf4j
@Component
public class RunNotifier {
    private final NotificationRepository notifications;
    @PersistenceContext private EntityManager em;

    public RunNotifier(NotificationRepository notifications) {
        this.notifications = notifications;
    }

    public void notify(AgentRun run, String title, String body) {
        if (run == null || run.getStartedBy() == null) return;
        try {
            notifications.save(Notification.builder()
                    .tenant(em.getReference(Tenant.class, run.getTenantId()))
                    .user(em.getReference(UserProfile.class, run.getStartedBy()))
                    .ticket(run.getTicketId() == null ? null : em.getReference(Ticket.class, run.getTicketId()))
                    .type(Notification.Type.AI_RUN)
                    .title(truncate(run.getItemKey() + " · " + title, 255))
                    .body(truncate(body, 2000))
                    .linkUrl(linkOf(run))
                    .build());
        } catch (RuntimeException e) {
            // A notification must never break the run it talks about.
            log.warn("Could not notify about run {}: {}", run.getId(), e.getMessage());
        }
    }

    /** In-app path of the run; the frontend only follows links under /app/. */
    static String linkOf(AgentRun run) { return "/app/ai/runs/" + run.getId(); }

    private static String truncate(String v, int max) { return v == null || v.length() <= max ? v : v.substring(0, max - 1) + "…"; }
}
