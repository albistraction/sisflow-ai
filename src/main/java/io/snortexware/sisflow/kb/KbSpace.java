package io.snortexware.sisflow.kb;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.time.OffsetDateTime;
import java.util.UUID;

/** A project's knowledge base: template, where it lives in Git, last sync and the public-page settings. */
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "kb_spaces")
public class KbSpace {
    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;
    @Column(name = "tenant_id", nullable = false) private UUID tenantId;
    @Column(name = "project_id", nullable = false) private UUID projectId;
    @Column(name = "template_id", nullable = false) @Builder.Default private String templateId = "sisflow/padrao@1";
    @Column(name = "git_root", nullable = false) @Builder.Default private String gitRoot = "docs/kb";
    @Column(name = "public_enabled", nullable = false) private boolean publicEnabled;
    @Column(name = "public_slug") private String publicSlug;
    @Column(name = "public_business_only", nullable = false) private boolean publicBusinessOnly;
    @Column(name = "public_schema", nullable = false) private boolean publicSchema;
    /** Publish every document except visibility: private (otherwise only the ones marked visibility: public). */
    @Column(name = "public_all", nullable = false) private boolean publicAll;
    @Column(name = "public_title") private String publicTitle;
    @Column(name = "last_sync_commit") private String lastSyncCommit;
    @Column(name = "last_sync_at") private OffsetDateTime lastSyncAt;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;
    @Column(name = "updated_at") private OffsetDateTime updatedAt;

    @PrePersist void onCreate() { createdAt = OffsetDateTime.now(); updatedAt = createdAt; }
    @PreUpdate void onUpdate() { updatedAt = OffsetDateTime.now(); }
}
