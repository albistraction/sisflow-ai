package io.snortexware.sisflow.ai;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.time.OffsetDateTime;
import java.util.UUID;

/** A question the agent asked during a run; whoever started the run (or a moderator) answers it in the app. */
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "agent_run_questions")
public class AgentRunQuestion {
    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;
    @Column(name = "tenant_id", nullable = false) private UUID tenantId;
    @Column(name = "run_id", nullable = false) private UUID runId;
    @Column(name = "step_index") private Integer stepIndex;
    @Column(nullable = false, columnDefinition = "TEXT") private String question;
    @Column(columnDefinition = "TEXT") private String answer;
    @Column(name = "asked_at", updatable = false) private OffsetDateTime askedAt;
    @Column(name = "answered_at") private OffsetDateTime answeredAt;
    @Column(name = "answered_by") private UUID answeredBy;

    @PrePersist void onCreate() { if (askedAt == null) askedAt = OffsetDateTime.now(); }
}
