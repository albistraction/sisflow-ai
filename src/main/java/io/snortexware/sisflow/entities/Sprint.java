package io.snortexware.sisflow.entities;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "sprints")
public class Sprint {
    @Id @UuidGenerator
    @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "tenant_id", nullable = false)
    @com.fasterxml.jackson.annotation.JsonIgnore
    private Tenant tenant;

    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "project_id")
    private Project project;

    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "team_id")
    private Team team;

    @Column(nullable = false) private String name;
    @Column(columnDefinition = "TEXT") private String goal;
    @Enumerated(EnumType.STRING) @Column(nullable = false) private State state;
    @Column(name = "starts_at") private LocalDate startsAt;
    @Column(name = "ends_at") private LocalDate endsAt;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;
    @Column(name = "updated_at") private OffsetDateTime updatedAt;
    @Column(name = "completed_points") private Integer completedPoints;
    @Column(name = "committed_points") private Integer committedPoints;
    @Column(name = "completed_items") private Integer completedItems;
    @Column(name = "committed_items") private Integer committedItems;

    public enum State { PLANNED, ACTIVE, COMPLETED }

    @PrePersist void onCreate() {
        createdAt = OffsetDateTime.now(); updatedAt = createdAt;
        if (state == null) state = State.PLANNED;
    }
    @PreUpdate void onUpdate() { updatedAt = OffsetDateTime.now(); }
}
