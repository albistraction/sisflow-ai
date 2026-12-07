package io.snortexware.sisflow.entities;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;
import java.time.OffsetDateTime;
import java.util.UUID;

@Data @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "notifications")
public class Notification {
    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false) private UUID id;
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "tenant_id", nullable = false) @com.fasterxml.jackson.annotation.JsonIgnore private Tenant tenant;
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "user_id", nullable = false) @com.fasterxml.jackson.annotation.JsonIgnore private UserProfile user;
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "actor_id") private UserProfile actor;
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "ticket_id") private Ticket ticket;
    @Enumerated(EnumType.STRING) @Column(nullable = false) private Type type;
    @Column(nullable = false) private String title;
    @Column(columnDefinition = "TEXT") private String body;
    /** In-app path to open (e.g. the AI run); the ticket is used when empty. */
    @Column(name = "link_url") private String linkUrl;
    @Column(name = "read_at") private OffsetDateTime readAt;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;
    public enum Type { ASSIGNED, MENTIONED, COMMENTED, STATUS_CHANGED, DUE_SOON, SPRINT_CHANGED, INTEGRATION, AI_RUN }
    @PrePersist void onCreate() { if (createdAt == null) createdAt = OffsetDateTime.now(); }
}
