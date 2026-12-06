package io.snortexware.sisflow.entities;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;
import java.time.OffsetDateTime;
import java.util.UUID;
@Data @Builder @NoArgsConstructor @AllArgsConstructor @Entity @Table(name="saved_views")
public class SavedView {
    @Id @UuidGenerator @Column(columnDefinition="uuid",updatable=false,nullable=false) private UUID id;
    @ManyToOne(fetch=FetchType.LAZY) @JoinColumn(name="tenant_id",nullable=false) @com.fasterxml.jackson.annotation.JsonIgnore private Tenant tenant;
    @ManyToOne(fetch=FetchType.LAZY) @JoinColumn(name="owner_id",nullable=false) private UserProfile owner;
    @Column(nullable=false) private String name;
    @Enumerated(EnumType.STRING) @Column(name="view_type",nullable=false) private Type viewType;
    @Column(name="filters_json",nullable=false,columnDefinition="TEXT") private String filtersJson;
    @Column(nullable=false) private Boolean shared;
    @Column(name="created_at",updatable=false) private OffsetDateTime createdAt;
    @Column(name="updated_at") private OffsetDateTime updatedAt;
    public enum Type { LIST, BOARD, ROADMAP }
    @PrePersist void create(){createdAt=OffsetDateTime.now();updatedAt=createdAt;if(shared==null)shared=false;}
    @PreUpdate void update(){updatedAt=OffsetDateTime.now();}
}
