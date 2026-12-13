package io.snortexware.sisflow.ai;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UuidGenerator;

import java.time.OffsetDateTime;
import java.util.UUID;

@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "agent_runs")
public class AgentRun {
    /** PROJECT: no card; the run works on a project as a whole (e.g. documenting it). */
    public enum Source { SISFLOW, ADO, PROJECT }
    public enum Status {
        QUEUED, CLAIMED, RUNNING, WAITING_APPROVAL, SUCCEEDED, FAILED, CANCELED;
        public boolean isTerminal() { return this == SUCCEEDED || this == FAILED || this == CANCELED; }
    }

    @Id @UuidGenerator @Column(columnDefinition = "uuid", updatable = false, nullable = false)
    private UUID id;
    @Column(name = "tenant_id", nullable = false) private UUID tenantId;
    @Column(name = "workflow_id") private UUID workflowId;
    @Column(name = "workflow_name", nullable = false) private String workflowName;
    @Column(name = "workflow_snapshot", nullable = false, columnDefinition = "TEXT") private String workflowSnapshot;
    @Enumerated(EnumType.STRING) @Column(nullable = false) private Source source;
    @Column(name = "ticket_id") private UUID ticketId;
    @Column(name = "ado_connection_id") private UUID adoConnectionId;
    @Column(name = "ado_work_item_id") private Long adoWorkItemId;
    @Column(name = "item_key", nullable = false) private String itemKey;
    @Column(nullable = false) private String title;
    @Column(name = "task_context", nullable = false, columnDefinition = "TEXT") private String taskContext;
    @Column(name = "extra_instructions", columnDefinition = "TEXT") private String extraInstructions;
    private String repository;
    @Column(name = "repository_id") private UUID repositoryId;
    @Column(name = "customer_id") private UUID customerId;
    @Column(name = "base_branch") private String baseBranch;
    @Column(name = "branch_name") private String branchName;
    @Enumerated(EnumType.STRING) @Column(nullable = false) private Status status;
    @Column(name = "current_step", nullable = false) private int currentStep;
    @Column(name = "resume_from_step", nullable = false) private int resumeFromStep;
    @Column(name = "retry_of_run_id") private UUID retryOfRunId;
    @Column(name = "workspace_key") private String workspaceKey;
    @Column(name = "agent_session_id") private String agentSessionId;
    @Column(name = "diff_snapshot", columnDefinition = "TEXT") private String diffSnapshot;
    @Column(name = "diff_updated_at") private OffsetDateTime diffUpdatedAt;
    /** Follow-up run: keeps working in the previous attempt's worktree and Claude session. */
    @Column(name = "continue_workspace", nullable = false) private boolean continueWorkspace;
    @Column(name = "started_by", nullable = false) private UUID startedBy;
    @Column(name = "claimed_by_token_id") private UUID claimedByTokenId;
    /** The machine the run was sent to (null: the first available of the starter's machines). */
    @Column(name = "target_runner_id") private UUID targetRunnerId;
    /** When the target machine is full or offline, another of the starter's machines may take the run. */
    @Column(name = "allow_fallback", nullable = false) @Builder.Default private boolean allowFallback = true;
    @Column(name = "runner_host") private String runnerHost;
    @Column(name = "claimed_at") private OffsetDateTime claimedAt;
    @Column(name = "heartbeat_at") private OffsetDateTime heartbeatAt;
    @Column(name = "approval_requested_at") private OffsetDateTime approvalRequestedAt;
    @Column(name = "approved_by") private UUID approvedBy;
    @Column(name = "pull_request_url") private String pullRequestUrl;
    /** Pipeline of the pull request as the runner last saw it (JSON), its overall status and when it was read. */
    @Column(name = "pr_checks", columnDefinition = "TEXT") private String prChecks;
    @Column(name = "pr_checks_status") private String prChecksStatus;
    @Column(name = "pr_checks_updated_at") private OffsetDateTime prChecksUpdatedAt;
    @Column(name = "result_summary", columnDefinition = "TEXT") private String resultSummary;
    @Column(name = "error_message") private String errorMessage;
    @Column(name = "created_at", updatable = false) private OffsetDateTime createdAt;
    @Column(name = "updated_at") private OffsetDateTime updatedAt;
    @Column(name = "finished_at") private OffsetDateTime finishedAt;

    @PrePersist void onCreate() { createdAt = OffsetDateTime.now(); updatedAt = createdAt; if (status == null) status = Status.QUEUED; }
    @PreUpdate void onUpdate() { updatedAt = OffsetDateTime.now(); }
}
