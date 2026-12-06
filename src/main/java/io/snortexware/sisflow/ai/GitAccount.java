package io.snortexware.sisflow.ai;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * A user's account on a GitHub host. SERVER accounts keep an encrypted token and are called by the SisFlow server;
 * RUNNER accounts (GitHub Enterprise behind a VPN) store no secret: the user's runner acts with its local `gh` login.
 */
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "git_accounts")
public class GitAccount {
    public enum Provider { GITHUB, GITHUB_ENTERPRISE }
    public enum Executor { SERVER, RUNNER }

    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;
    @Column(name = "tenant_id", nullable = false) private UUID tenantId;
    @Column(name = "user_id", nullable = false) private UUID userId;
    @Column(nullable = false) private String name;
    @Enumerated(EnumType.STRING) @Column(nullable = false) private Provider provider;
    @Column(nullable = false) private String host;
    @Column(name = "api_url", nullable = false) private String apiUrl;
    @Enumerated(EnumType.STRING) @Column(nullable = false) private Executor executor;
    @Column(name = "token_encrypted", columnDefinition = "TEXT") private String tokenEncrypted;
    private String login;
    @Column(nullable = false) private boolean verified;
    @Column(name = "last_error") private String lastError;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;
    @Column(name = "updated_at") private OffsetDateTime updatedAt;

    @PrePersist void onCreate() { createdAt = OffsetDateTime.now(); updatedAt = createdAt; }
    @PreUpdate void onUpdate() { updatedAt = OffsetDateTime.now(); }
}
