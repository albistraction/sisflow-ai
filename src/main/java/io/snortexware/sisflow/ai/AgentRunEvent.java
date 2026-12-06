package io.snortexware.sisflow.ai;

import jakarta.persistence.*;
import lombok.*;

import java.time.OffsetDateTime;
import java.util.UUID;

@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "agent_run_events")
public class AgentRunEvent {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @Column(name = "run_id", nullable = false) private UUID runId;
    @Column(name = "step_index") private Integer stepIndex;
    @Column(nullable = false) private String level;
    @Column(nullable = false) private String kind;
    @Column(nullable = false, columnDefinition = "TEXT") private String message;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;

    @PrePersist void onCreate() { createdAt = OffsetDateTime.now(); }
}
