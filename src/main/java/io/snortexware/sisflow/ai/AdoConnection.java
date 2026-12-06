package io.snortexware.sisflow.ai;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.time.OffsetDateTime;
import java.util.UUID;

@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "ado_connections")
public class AdoConnection {
    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;
    @Column(name = "tenant_id", nullable = false) private UUID tenantId;
    @Column(nullable = false) private String name;
    @Column(name = "organization_url", nullable = false) private String organizationUrl;
    @Column(name = "project_name", nullable = false) private String projectName;
    @Column(name = "pat_encrypted", nullable = false) private String patEncrypted;
    @Column(name = "default_repository") private String defaultRepository;
    /** SisFlow project that receives this connection's cards (defines repository and customer). */
    @Column(name = "project_id") private UUID projectId;
    @Column(name = "default_target_branch", nullable = false) private String defaultTargetBranch;
    @Column(name = "active_state", nullable = false) private String activeState;
    @Column(name = "review_state") private String reviewState;
    @Column(name = "done_state") private String doneState;
    @Column(name = "default_query", columnDefinition = "TEXT") private String defaultQuery;
    @Column(nullable = false) private boolean enabled;
    @Column(nullable = false) private boolean verified;
    @Column(name = "last_error") private String lastError;
    @Column(name = "last_checked_at") private OffsetDateTime lastCheckedAt;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;
    @Column(name = "updated_at") private OffsetDateTime updatedAt;

    @PrePersist void onCreate() { createdAt = OffsetDateTime.now(); updatedAt = createdAt; }
    @PreUpdate void onUpdate() { updatedAt = OffsetDateTime.now(); }
}
