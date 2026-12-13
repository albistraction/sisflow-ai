package io.snortexware.sisflow.kb;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * One Markdown document of a project's knowledge base, addressed by its path under the KB root (flows/x.md).
 * source says who wrote the current version (manual = edited in the app, git = synced from the repository,
 * schema = generated from an uploaded schema, ai = written by an agent). pendingExport marks app edits that the
 * runner still has to write back to the repository; gitHash is the SHA-256 of the content last seen in Git.
 */
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "kb_documents")
public class KbDocument {
    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;
    @Column(name = "tenant_id", nullable = false) private UUID tenantId;
    @Column(name = "space_id", nullable = false) private UUID spaceId;
    @Column(nullable = false) private String path;
    @Column(name = "doc_type") private String docType;
    @Column(nullable = false) private String title;
    private String summary;
    @Column(nullable = false, columnDefinition = "TEXT") private String content;
    @Column(nullable = false) @Builder.Default private String visibility = "private";
    @Column(nullable = false) @Builder.Default private String source = "manual";
    @Column(nullable = false) @Builder.Default private int version = 1;
    @Column(name = "git_hash") private String gitHash;
    @Column(name = "git_commit") private String gitCommit;
    @Column(name = "pending_export", nullable = false) private boolean pendingExport;
    @Column(nullable = false) private boolean deleted;
    @Column(name = "updated_by") private UUID updatedBy;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;
    @Column(name = "updated_at") private OffsetDateTime updatedAt;

    @PrePersist void onCreate() { createdAt = OffsetDateTime.now(); if (updatedAt == null) updatedAt = createdAt; }
}
