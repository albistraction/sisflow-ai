package io.snortexware.sisflow.entities;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.time.OffsetDateTime;
import java.util.UUID;

/** Tenant-scoped Jenkins controller credentials and health metadata. Secrets are encrypted at rest. */
@Data @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "jenkins_connections")
public class JenkinsConnection {
    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;
    @JsonIgnore @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "tenant_id", nullable = false)
    private Tenant tenant;
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "project_id", nullable = false)
    private Project project;
    @Column(nullable = false, length = 120) private String name;
    @Column(name = "base_url", nullable = false, length = 1000) private String baseUrl;
    @Column(nullable = false, length = 255) private String username;
    @JsonIgnore @Column(name = "api_token_encrypted", nullable = false, columnDefinition = "TEXT")
    private String apiTokenEncrypted;
    @JsonIgnore @Column(name = "webhook_secret_encrypted", nullable = false, columnDefinition = "TEXT")
    private String webhookSecretEncrypted;
    @Column(nullable = false) private Boolean enabled;
    @Column(nullable = false) private Boolean verified;
    @Column(name = "jenkins_version", length = 80) private String jenkinsVersion;
    @Column(name = "last_error", length = 500) private String lastError;
    @Column(name = "last_checked_at") private OffsetDateTime lastCheckedAt;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;
    @Column(name = "updated_at") private OffsetDateTime updatedAt;

    @PrePersist void create() {
        createdAt = OffsetDateTime.now(); updatedAt = createdAt;
        if (enabled == null) enabled = true;
        if (verified == null) verified = false;
    }
    @PreUpdate void update() { updatedAt = OffsetDateTime.now(); }
}
