package io.snortexware.sisflow.entities;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.time.OffsetDateTime;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "projects")
public class Project {

    @Id
    @UuidGenerator
    @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name="tenant_id",nullable=false)
    @com.fasterxml.jackson.annotation.JsonIgnore private Tenant tenant;

    @Column(name="project_key",nullable=false,length=12) private String projectKey;
    @Column(nullable=false,length=7) @Builder.Default private String color="#2563EB";
    @Column(nullable=false,length=50) @Builder.Default private String icon="folder-git-2";
    @ManyToOne(fetch=FetchType.LAZY) @JoinColumn(name="default_team_id") private Team defaultTeam;
    @Column(name="support_enabled",nullable=false) @Builder.Default private Boolean supportEnabled=true;
    @Column(name="delivery_enabled",nullable=false) @Builder.Default private Boolean deliveryEnabled=true;

    @Column(name = "name", nullable = false)
    private String name;

    @Column(name = "description", columnDefinition = "TEXT")
    private String description;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "system_id", nullable = false)
    private System system;

    @Column(name = "github_repository")
    private String githubRepository;

    @Column(name = "github_owner")
    private String githubOwner;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "pull_request_status_id")
    private TicketStatusConfig pullRequestStatus;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false)
    private Status status;

    @Column(name = "created_at", updatable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at")
    private OffsetDateTime updatedAt;

    public enum Status {
        active, inactive, archived
    }

    @PrePersist
    protected void onCreate() {
        createdAt = OffsetDateTime.now();
        updatedAt = OffsetDateTime.now();
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = OffsetDateTime.now();
    }
}
