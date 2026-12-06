package io.snortexware.sisflow.ai;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.time.OffsetDateTime;
import java.util.UUID;

/** Work only a runner can reach (e.g. a GitHub Enterprise behind a VPN). Picked up by the requesting user's runners. */
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "runner_commands")
public class RunnerCommand {
    public enum Type { LIST_REPOS, CREATE_REPO }
    public enum Status { PENDING, CLAIMED, DONE, FAILED, EXPIRED }

    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;
    @Column(name = "tenant_id", nullable = false) private UUID tenantId;
    @Column(name = "user_id", nullable = false) private UUID userId;
    @Column(name = "customer_id") private UUID customerId;
    @Enumerated(EnumType.STRING) @Column(nullable = false) private Type type;
    /** Git host the command targets; only runners logged in to it (gh auth) claim the command. */
    @Column(nullable = false) private String host;
    @Column(nullable = false, columnDefinition = "TEXT") private String payload;
    @Enumerated(EnumType.STRING) @Column(nullable = false) private Status status;
    @Column(columnDefinition = "TEXT") private String result;
    private String error;
    @Column(name = "claimed_by_token_id") private UUID claimedByTokenId;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;
    @Column(name = "claimed_at") private OffsetDateTime claimedAt;
    @Column(name = "finished_at") private OffsetDateTime finishedAt;

    @PrePersist void onCreate() { createdAt = OffsetDateTime.now(); if (status == null) status = Status.PENDING; }
}
