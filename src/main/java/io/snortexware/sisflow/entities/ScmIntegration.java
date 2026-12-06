package io.snortexware.sisflow.entities;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;
import java.time.OffsetDateTime;
import java.util.UUID;

@Data @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "scm_integrations")
public class ScmIntegration {
    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "tenant_id", nullable = false)
    @JsonIgnore private Tenant tenant;
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "project_id")
    private Project project;
    @Enumerated(EnumType.STRING) @Column(nullable = false) private Provider provider;
    @Column(name = "base_url") private String baseUrl;
    @Column(name = "repository_owner", nullable = false) private String repositoryOwner;
    @Column(name = "repository_name", nullable = false) private String repositoryName;
    @JsonIgnore @Column(name = "access_token_encrypted") private String accessTokenEncrypted;
    @JsonIgnore @Column(name = "webhook_secret") private String webhookSecret;
    @Column(nullable = false) private Boolean enabled;
    @Column(name = "git_account_id") private UUID gitAccountId;
    @Column(name = "ado_connection_id") private UUID adoConnectionId;
    @Column(name = "host") private String host;
    /** host/owner/repo, lower case (ADO: dev.azure.com/org/project/repo). Unique per tenant. */
    @Column(name = "slug") private String slug;
    @Column(name = "clone_url") private String cloneUrl;
    @Column(name = "web_url") private String webUrl;
    @Column(name = "default_branch", nullable = false) private String defaultBranch;
    @Column(name = "is_default", nullable = false) private boolean isDefault;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;
    @Column(name = "updated_at") private OffsetDateTime updatedAt;
    public enum Provider { GITHUB, GITLAB, GITHUB_ENTERPRISE, AZURE_REPOS }
    @PrePersist void onCreate() { createdAt = OffsetDateTime.now(); updatedAt = createdAt; if (enabled == null) enabled = true; if (defaultBranch == null) defaultBranch = "main"; }
    @PreUpdate void onUpdate() { updatedAt = OffsetDateTime.now(); }
}
