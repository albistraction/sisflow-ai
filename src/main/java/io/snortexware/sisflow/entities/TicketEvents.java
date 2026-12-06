package io.snortexware.sisflow.entities;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;

import java.util.UUID;

/** Bridge from JPA entity callbacks (not Spring beans) to Spring application events. */
@Component
public class TicketEvents {
    public record StatusChanged(UUID ticketId, UUID statusId) {}

    private static volatile ApplicationEventPublisher publisher;

    public TicketEvents(ApplicationEventPublisher publisher) { TicketEvents.publisher = publisher; }

    static void statusChanged(UUID ticketId, UUID statusId) {
        ApplicationEventPublisher p = publisher;
        if (p != null && ticketId != null) p.publishEvent(new StatusChanged(ticketId, statusId));
    }
}
