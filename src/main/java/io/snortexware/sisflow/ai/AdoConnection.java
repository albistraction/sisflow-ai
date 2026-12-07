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
    /** Board sync: ADO work items matched by syncQuery (or the default query) become SisFlow items in projectId. */
    @Column(name = "sync_enabled", nullable = false) private boolean syncEnabled;
    @Column(name = "sync_query", columnDefinition = "TEXT") private String syncQuery;
    @Column(name = "sync_user_id") private UUID syncUserId;
    @Column(name = "last_synced_at") private OffsetDateTime lastSyncedAt;
    @Column(name = "sync_error", length = 1000) private String syncError;
    @Column(name = "sync_stats") private String syncStats;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;
    @Column(name = "updated_at") private OffsetDateTime updatedAt;

    @PrePersist void onCreate() { createdAt = OffsetDateTime.now(); updatedAt = createdAt; }
    @PreUpdate void onUpdate() { updatedAt = OffsetDateTime.now(); }
    /** Team and board of the ADO project that the SisFlow board mirrors. */
    @Column(name = "board_team", length = 255) private String boardTeam;
    @Column(name = "board_name", length = 255) private String boardName;
    /** Board definition as read from ADO (columns, lanes, card rules, team areas), JSON. */
    @Column(name = "board_config", columnDefinition = "text") private String boardConfig;
    @Column(name = "board_config_at") private java.time.OffsetDateTime boardConfigAt;
}
