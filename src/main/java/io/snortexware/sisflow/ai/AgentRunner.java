package io.snortexware.sisflow.ai;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.time.OffsetDateTime;
import java.util.UUID;

/** A machine running sisflow-agent (token + runner name), as last reported by the runner itself. */
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "agent_runners")
public class AgentRunner {
    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;
    @Column(name = "tenant_id", nullable = false) private UUID tenantId;
    @Column(name = "token_id", nullable = false) private UUID tokenId;
    @Column(name = "user_id", nullable = false) private UUID userId;
    @Column(nullable = false) private String name;
    private String hostname;
    private String os;
    private String version;
    @Column(name = "rustdesk_id") private String rustdeskId;
    @Column(name = "gh_hosts") private String ghHosts;
    @Column(name = "last_seen_at") private OffsetDateTime lastSeenAt;
    /** How many runs this machine executes at the same time (worktrees keep them apart). */
    @Column(name = "max_runs", nullable = false) @Builder.Default private int maxRuns = 1;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;

    @PrePersist void onCreate() { createdAt = OffsetDateTime.now(); }
}
