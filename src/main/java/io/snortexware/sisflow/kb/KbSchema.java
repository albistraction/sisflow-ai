package io.snortexware.sisflow.kb;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.time.OffsetDateTime;
import java.util.UUID;

/** One uploaded version of a database's canonical schema (sisflow.kb.schema/1), with what changed from the previous one. */
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "kb_schemas")
public class KbSchema {
    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;
    @Column(name = "tenant_id", nullable = false) private UUID tenantId;
    @Column(name = "space_id", nullable = false) private UUID spaceId;
    @Column(name = "database_name", nullable = false) private String databaseName;
    @Column(nullable = false) private int version;
    @Column(nullable = false) private String adapter;
    @Column(name = "source_commit") private String sourceCommit;
    @Column(nullable = false, columnDefinition = "TEXT") private String content;
    @Column(name = "table_count", nullable = false) private int tableCount;
    @Column(columnDefinition = "TEXT") private String changes;
    @Column(name = "uploaded_by") private UUID uploadedBy;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;

    @PrePersist void onCreate() { createdAt = OffsetDateTime.now(); }
}
