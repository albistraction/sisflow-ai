package io.snortexware.sisflow.entities;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;
import java.time.OffsetDateTime;
import java.util.UUID;

@Data @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "work_item_relations")
public class WorkItemRelation {
    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false) private UUID id;
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "tenant_id", nullable = false) @com.fasterxml.jackson.annotation.JsonIgnore private Tenant tenant;
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "source_ticket_id", nullable = false) private Ticket source;
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "target_ticket_id", nullable = false) private Ticket target;
    @Enumerated(EnumType.STRING) @Column(name = "relation_type", nullable = false) private Type relationType;
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "created_by", nullable = false) private UserProfile createdBy;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;
    public enum Type { BLOCKS, RELATES_TO, DUPLICATES }
    @PrePersist void onCreate() { if (createdAt == null) createdAt = OffsetDateTime.now(); }
}
