package io.snortexware.sisflow.ai;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.time.OffsetDateTime;
import java.util.UUID;

/** Personal access token used by the local runner (monitor) and the MCP server. Only the SHA-256 hash is stored. */
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "agent_tokens")
public class AgentToken {
    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;
    @Column(name = "tenant_id", nullable = false) private UUID tenantId;
    @Column(name = "user_id", nullable = false) private UUID userId;
    @Column(nullable = false) private String name;
    @Column(name = "token_prefix", nullable = false) private String tokenPrefix;
    @Column(name = "token_hash", nullable = false, unique = true) private String tokenHash;
    @Column(name = "tenant_wide", nullable = false) private boolean tenantWide;
    /** Customer whose projects this runner serves; null = every customer. */
    @Column(name = "customer_id") private UUID customerId;
    @Column(name = "last_used_at") private OffsetDateTime lastUsedAt;
    @Column(name = "last_used_host") private String lastUsedHost;
    @Column(name = "expires_at") private OffsetDateTime expiresAt;
    @Column(name = "revoked_at") private OffsetDateTime revokedAt;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;

    @PrePersist void onCreate() { createdAt = OffsetDateTime.now(); }

    public boolean isActive() {
        OffsetDateTime now = OffsetDateTime.now();
        return revokedAt == null && (expiresAt == null || expiresAt.isAfter(now));
    }
}
