package io.snortexware.sisflow.entities;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;
import java.time.OffsetDateTime;
import java.util.UUID;

@Data @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "labels")
public class Label {
    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "tenant_id", nullable = false)
    @com.fasterxml.jackson.annotation.JsonIgnore
    private Tenant tenant;
    @Column(nullable = false, length = 80) private String name;
    @Column(nullable = false, length = 7) private String color;
    @Column(columnDefinition = "TEXT") private String description;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;
    @PrePersist void onCreate() { if (createdAt == null) createdAt = OffsetDateTime.now(); }
}
