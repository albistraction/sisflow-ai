package io.snortexware.sisflow.entities;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;import lombok.*;import org.hibernate.annotations.UuidGenerator;import java.time.OffsetDateTime;import java.util.UUID;
@Data @Builder @NoArgsConstructor @AllArgsConstructor @Entity @Table(name="query_definitions")
public class QueryDefinition{
 @Id @UuidGenerator @Column(columnDefinition="uuid",updatable=false,nullable=false) private UUID id;
 @ManyToOne(fetch=FetchType.LAZY)@JoinColumn(name="tenant_id",nullable=false)@JsonIgnore private Tenant tenant;
 @ManyToOne(fetch=FetchType.LAZY)@JoinColumn(name="owner_id",nullable=false) private UserProfile owner;
 @ManyToOne(fetch=FetchType.LAZY)@JoinColumn(name="team_id") private Team team;
 @ManyToOne(fetch=FetchType.LAZY)@JoinColumn(name="project_id") private Project project;
 @Column(nullable=false)private String name;@Column(columnDefinition="TEXT")private String description;
 @Column(name="query_text",nullable=false,columnDefinition="TEXT")private String queryText;
 @Column(name="columns_json",nullable=false,columnDefinition="TEXT")@Builder.Default private String columnsJson="[\"code\",\"title\",\"status\",\"assignee\",\"updatedAt\"]";
 @Column(nullable=false)@Builder.Default private Boolean shared=false;@Column(nullable=false)@Builder.Default private Boolean pinned=false;
 @Column(name="created_at",updatable=false)private OffsetDateTime createdAt;@Column(name="updated_at")private OffsetDateTime updatedAt;
 @PrePersist void create(){createdAt=OffsetDateTime.now();updatedAt=createdAt;}@PreUpdate void update(){updatedAt=OffsetDateTime.now();}
}
