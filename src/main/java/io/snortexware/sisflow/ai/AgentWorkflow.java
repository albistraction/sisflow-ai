package io.snortexware.sisflow.ai;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.time.OffsetDateTime;
import java.util.UUID;

/** A configurable sequence of steps executed by the runner when a card is "played". Steps are stored as validated JSON. */
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "agent_workflows")
public class AgentWorkflow {
    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;
    @Column(name = "tenant_id", nullable = false) private UUID tenantId;
    @Column(nullable = false) private String name;
    private String description;
    @Column(nullable = false, columnDefinition = "TEXT") private String steps;
    @Column(name = "system_prompt", columnDefinition = "TEXT") private String systemPrompt;
    @Column(name = "mcp_servers", columnDefinition = "TEXT") private String mcpServers;
    @Column(name = "allowed_tools") private String allowedTools;
    private String model;
    @Column(name = "permission_mode", nullable = false) private String permissionMode;
    @Column(name = "branch_pattern", nullable = false) private String branchPattern;
    /** Card key in branches, commits and PRs ({id}, {code}, {project}); empty = automatic (AB#id for Azure cards, SF-code otherwise). */
    @Column(name = "key_pattern") private String keyPattern;
    @Column(name = "is_default", nullable = false) private boolean isDefault;
    /** Gives the agent the GitHub MCP server, with the repository account's token (accounts with a stored token only). */
    @Column(name = "github_mcp", nullable = false) private boolean githubMcp;
    /** Gives the agent the SisFlow MCP server: progress log, comments, questions to the run's owner and other cards' details. */
    @Builder.Default @Column(name = "sisflow_mcp", nullable = false) private boolean sisflowMcp = true;
    /** Off: the run gets no branch nor worktree, only an empty scratch folder (test-only workflows); git and PR steps are refused. */
    @Builder.Default @Column(name = "use_worktree", nullable = false) private boolean useWorktree = true;
    @Column(name = "created_by") private UUID createdBy;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;
    @Column(name = "updated_at") private OffsetDateTime updatedAt;

    @PrePersist void onCreate() { createdAt = OffsetDateTime.now(); updatedAt = createdAt; }
    @PreUpdate void onUpdate() { updatedAt = OffsetDateTime.now(); }
}
