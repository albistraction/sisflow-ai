package io.snortexware.sisflow.ai;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.util.UUID;

/** A person's default machine for one project: used in Play before their general order of machines. */
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "runner_project_defaults")
public class RunnerProjectDefault {
    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;
    @Column(name = "tenant_id", nullable = false) private UUID tenantId;
    @Column(name = "user_id", nullable = false) private UUID userId;
    @Column(name = "project_id", nullable = false) private UUID projectId;
    @Column(name = "runner_id", nullable = false) private UUID runnerId;
}
