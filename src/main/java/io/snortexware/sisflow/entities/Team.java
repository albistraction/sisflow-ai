package io.snortexware.sisflow.entities;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;
import java.time.OffsetDateTime;
import java.util.*;

@Data @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name="teams", uniqueConstraints=@UniqueConstraint(columnNames={"tenant_id","slug"}))
public class Team {
    @Id @UuidGenerator @Column(columnDefinition="uuid",updatable=false,nullable=false) private UUID id;
    @ManyToOne(fetch=FetchType.LAZY) @JoinColumn(name="tenant_id",nullable=false) @JsonIgnore private Tenant tenant;
    @Column(nullable=false,length=120) private String name;
    @Column(nullable=false,length=80) private String slug;
    @Column(columnDefinition="TEXT") private String description;
    @Column(nullable=false,length=7) @Builder.Default private String color="#2563EB";
    @Column(nullable=false,length=50) @Builder.Default private String icon="users";
    @Column(name="default_wip_limit") private Integer defaultWipLimit;
    @Column(nullable=false) @Builder.Default private Boolean active=true;
    @Column(name="created_at",updatable=false) private OffsetDateTime createdAt;
    @Column(name="updated_at") private OffsetDateTime updatedAt;
    @PrePersist void create(){createdAt=OffsetDateTime.now();updatedAt=createdAt;}
    @PreUpdate void update(){updatedAt=OffsetDateTime.now();}
}
