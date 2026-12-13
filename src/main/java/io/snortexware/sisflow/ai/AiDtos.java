package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Request/response contracts of the AI pipeline. Responses never carry token hashes or PATs. */
public final class AiDtos {
    private AiDtos() {}

    // Tokens
    public record CreateTokenRequest(@NotBlank @Size(max = 120) String name, Boolean tenantWide,
                                     @Min(0) @Max(3650) Integer expiresInDays, UUID customerId) {}
    public record TokenView(UUID id, String name, String tokenPrefix, boolean tenantWide, UUID customerId, String customerName,
                            OffsetDateTime lastUsedAt, String lastUsedHost, OffsetDateTime expiresAt, OffsetDateTime revokedAt,
                            OffsetDateTime createdAt) {
        static TokenView of(AgentToken t, String customerName) {
            return new TokenView(t.getId(), t.getName(), t.getTokenPrefix(), t.isTenantWide(), t.getCustomerId(), customerName,
                    t.getLastUsedAt(), t.getLastUsedHost(), t.getExpiresAt(), t.getRevokedAt(), t.getCreatedAt());
        }
    }
    public record IssuedTokenView(TokenView token, String plaintext) {}

    // ADO connections
    public record SaveAdoConnectionRequest(@NotBlank @Size(max = 120) String name,
                                           @NotBlank @Size(max = 500) String organizationUrl,
                                           @NotBlank @Size(max = 255) String projectName,
                                           @Size(max = 500) String personalAccessToken,
                                           @Size(max = 255) String defaultRepository,
                                           @Size(max = 255) String defaultTargetBranch,
                                           @Size(max = 80) String activeState,
                                           @Size(max = 80) String reviewState,
                                           @Size(max = 80) String doneState,
                                           @Size(max = 4000) String defaultQuery,
                                           UUID projectId,
                                           Boolean syncEnabled,
                                           @Size(max = 4000) String syncQuery,
                                           @Size(max = 255) String boardTeam,
                                           @Size(max = 255) String boardName) {}
    /** What to list from Azure DevOps with a token: projects, then teams of a project, then boards of a team. */
    public record AdoDiscoverRequest(UUID connectionId, @Size(max = 500) String organizationUrl, @Size(max = 500) String personalAccessToken,
                                     @Size(max = 255) String project, @Size(max = 255) String team) {}
    public record AdoDiscoverView(java.util.List<String> projects, java.util.List<String> teams, java.util.List<String> boards) {}
    /** The ADO project, team and board that the SisFlow board mirrors. */
    public record AdoSelectBoardRequest(@NotBlank @Size(max = 255) String project, @NotBlank @Size(max = 255) String team,
                                        @NotBlank @Size(max = 255) String board) {}
    /** Where to put a card on the mirrored ADO board. */
    public record AdoMoveRequest(@NotBlank @Size(max = 255) String column, Boolean done, @Size(max = 255) String lane) {}
    public record AdoConnectionView(UUID id, String name, String organizationUrl, String projectName, String defaultRepository,
                                    String defaultTargetBranch, String activeState, String reviewState, String doneState,
                                    String defaultQuery, boolean enabled, boolean verified, String lastError,
                                    OffsetDateTime lastCheckedAt, OffsetDateTime createdAt, UUID projectId,
                                    boolean syncEnabled, String syncQuery, OffsetDateTime lastSyncedAt, String syncError, String syncStats,
                                    String boardTeam, String boardName) {
        static AdoConnectionView of(AdoConnection c) {
            return new AdoConnectionView(c.getId(), c.getName(), c.getOrganizationUrl(), c.getProjectName(), c.getDefaultRepository(),
                    c.getDefaultTargetBranch(), c.getActiveState(), c.getReviewState(), c.getDoneState(), c.getDefaultQuery(),
                    c.isEnabled(), c.isVerified(), c.getLastError(), c.getLastCheckedAt(), c.getCreatedAt(), c.getProjectId(),
                    c.isSyncEnabled(), c.getSyncQuery(), c.getLastSyncedAt(), c.getSyncError(), c.getSyncStats(),
                    c.getBoardTeam(), c.getBoardName());
        }
    }

    // Git accounts
    public record SaveGitAccountRequest(@Size(max = 120) String name,
                                        @NotBlank @Size(max = 255) @Pattern(regexp = "^[A-Za-z0-9.-]+$") String host,
                                        @Size(max = 500) String token) {}
    public record GitAccountView(UUID id, String name, GitAccount.Provider provider, String host, GitAccount.Executor executor,
                                 boolean hasToken, String login, boolean verified, String lastError, OffsetDateTime createdAt) {
        static GitAccountView of(GitAccount a) {
            return new GitAccountView(a.getId(), a.getName(), a.getProvider(), a.getHost(), a.getExecutor(), a.getTokenEncrypted() != null,
                    a.getLogin(), a.isVerified(), a.getLastError(), a.getCreatedAt());
        }
    }

    // Repositories
    public record RepositoryView(UUID id, io.snortexware.sisflow.entities.ScmIntegration.Provider provider, String host,
                                 String owner, String name, String fullName, String slug, String cloneUrl, String webUrl,
                                 String defaultBranch, boolean isDefault, UUID projectId, String projectName, String projectKey,
                                 UUID customerId, String customerName, UUID gitAccountId, UUID adoConnectionId,
                                 String pullRequestVia, OffsetDateTime createdAt) {}
    public record LinkRepositoryRequest(UUID projectId, @Size(max = 1000) String remoteUrl, UUID gitAccountId, UUID adoConnectionId,
                                        @Size(max = 255) @Pattern(regexp = "^[A-Za-z0-9._/-]*$") String defaultBranch,
                                        Boolean makeDefault, Boolean createProject, UUID customerId) {}
    public record UpdateRepositoryRequest(UUID projectId, @Size(max = 255) @Pattern(regexp = "^[A-Za-z0-9._/-]*$") String defaultBranch,
                                          Boolean makeDefault) {}
    public record CreateRemoteRepoRequest(@NotBlank @Pattern(regexp = "^[A-Za-z0-9_.-]{1,100}$") String name,
                                          @Size(max = 100) @Pattern(regexp = "^[A-Za-z0-9_.-]*$") String owner,
                                          Boolean isPrivate, @Size(max = 350) String description,
                                          UUID projectId, Boolean createProject, UUID customerId) {}
    /** status DONE (repos/repo filled) or PENDING (a runner was asked; poll /ai/runner-commands/{commandId}), FAILED/EXPIRED with error. */
    public record RemoteResult(String status, UUID commandId, List<RemoteRepo> repos, RemoteRepo repo, RepositoryView linked, String error) {}
    public record RunPreview(UUID projectId, String projectName, String customerName, List<RepositoryView> repositories,
                             UUID defaultRepositoryId, String message) {}

    // Runner: repository scan and commands
    public record ScanEntry(@NotBlank @Size(max = 1000) String remoteUrl, @Size(max = 500) String folder,
                            @Size(max = 255) String defaultBranch) {}
    public record ScanRequest(@NotNull @Size(max = 500) List<@Valid ScanEntry> repos) {}
    public record ScanResult(String remoteUrl, String slug, String status, UUID repositoryId, UUID projectId, String projectName,
                             String projectKey, String message) {}
    public record CommandClaimRequest(@Size(max = 50) List<@Size(max = 255) String> hosts) {}

    // Remote workspace / runners / RustDesk
    public record RunnerHelloRequest(@NotBlank @Size(max = 255) String name, @Size(max = 255) String hostname, @Size(max = 100) String os,
                                     @Size(max = 50) String version, @Size(max = 50) @Pattern(regexp = "^[0-9A-Za-z_-]*$") String rustdeskId,
                                     @Size(max = 50) List<@Size(max = 255) String> ghHosts) {}
    public record RunnerView(UUID id, String name, String hostname, String os, String version, String rustdeskId, boolean online,
                             OffsetDateTime lastSeenAt, String tokenName, String customerName, String ownerName, boolean mine,
                             UUID activeRunId, String activeRunKey, String activeRunTitle, Map<String, UUID> gitAccounts,
                             /** Runs at the same time, runs it is busy with, place in the caller's order (0 = default; null = not usable), shared with the tenant. */
                             int maxRuns, long busyRuns, Integer position, boolean shared) {}
    /** A person's default machine for a project. */
    public record RunnerProjectDefaultView(UUID projectId, String projectName, UUID runnerId, String runnerName) {}
    public record RunnerProjectDefaultRequest(UUID runnerId) {}
    public record RunnerLimitRequest(@jakarta.validation.constraints.Min(1) @jakarta.validation.constraints.Max(RunnerDispatchService.MAX_RUNS_LIMIT) int maxRuns) {}
    /** The caller's machines in order of preference; the first is the default. */
    public record RunnerOrderRequest(@NotNull @Size(max = 50) List<UUID> runnerIds) {}
    /** The Git accounts (the caller's own, at most one per host) a machine uses. */
    public record RunnerGitAccountsRequest(@NotNull @Size(max = 20) List<UUID> accountIds) {}
    public record RemoteAccessView(String idServer, String relayServer, String apiServer, String publicKey, String webClientUrl,
                                   String linkTemplate, String configString, boolean configured) {}
    public record SaveRemoteAccessRequest(@Size(max = 255) @Pattern(regexp = "^[A-Za-z0-9.:-]*$") String idServer,
                                          @Size(max = 255) @Pattern(regexp = "^[A-Za-z0-9.:-]*$") String relayServer,
                                          @Size(max = 255) @Pattern(regexp = "^(https?://[^\\s]+)?$") String apiServer,
                                          @Size(max = 255) @Pattern(regexp = "^[A-Za-z0-9+/=_-]*$") String publicKey,
                                          @Size(max = 500) @Pattern(regexp = "^(https://[^\\s]+)?$") String webClientUrl,
                                          @Size(max = 500) @Pattern(regexp = "^((https://|rustdesk://|\\{webClient\\})[^\\s]*)?$") String linkTemplate,
                                          @Size(max = 2000) @Pattern(regexp = "^[A-Za-z0-9+/=_.-]*$") String configString) {}
    public record WorkspaceRequest(@Size(max = 1000) String path, @Size(max = 1_000_000) String content,
                                   @Size(max = 2000) String message, Boolean push) {}
    public record CommandView(UUID id, String type, String status, JsonNode result, String error) {}
    public record ScreenRequest(@NotBlank @Size(max = 30_000) String sdp) {}
    public record FollowUpRequest(@NotBlank @Size(max = 8000) String instruction, Boolean commitAndPush) {}
    public record CommandResultRequest(@NotNull Boolean ok, JsonNode result, @Size(max = 2000) String error) {}

    // Workflows
    public record SaveWorkflowRequest(@NotBlank @Size(max = 120) String name, @Size(max = 1000) String description,
                                      @NotNull JsonNode steps, @Size(max = 20000) String systemPrompt, JsonNode mcpServers,
                                      @Size(max = 2000) String allowedTools, @Size(max = 80) String model,
                                      @Size(max = 40) String permissionMode, @Size(max = 255) String branchPattern,
                                      Boolean githubMcp, @Size(max = 40) String keyPattern, Boolean sisflowMcp,
                                      Boolean useWorktree) {}
    public record WorkflowView(UUID id, String name, String description, List<WorkflowDefinition.Step> steps, String systemPrompt,
                               JsonNode mcpServers, String allowedTools, String model, String permissionMode, String branchPattern,
                               boolean isDefault, boolean githubMcp, OffsetDateTime updatedAt, String keyPattern, boolean sisflowMcp,
                               boolean useWorktree) {}

    // Runs
    public record StartRunRequest(UUID workflowId, UUID ticketId, Long ticketCode, UUID adoConnectionId, Long adoWorkItemId,
                                  UUID repositoryId,
                                  @Size(max = 255) @Pattern(regexp = "^[A-Za-z0-9._ /-]*$") String repository,
                                  @Size(max = 255) @Pattern(regexp = "^[A-Za-z0-9._/-]*$") String baseBranch,
                                  @Size(max = 8000) String extraInstructions,
                                  /** Run without a card: the project to work on, and an optional title for the run. */
                                  UUID projectId, @Size(max = 300) String title,
                                  /** Machine: runnerId, or anyRunner for the first available of the starter's machines; neither = the starter's default. */
                                  UUID runnerId, Boolean anyRunner, Boolean allowFallback) {}
    public record RunView(UUID id, String workflowName, UUID workflowId, AgentRun.Source source, UUID ticketId,
                          UUID adoConnectionId, Long adoWorkItemId, String itemKey, String title, String repository,
                          String baseBranch, String branchName, AgentRun.Status status, int currentStep, int totalSteps,
                          List<String> stepNames, String runnerHost, OffsetDateTime heartbeatAt, String pullRequestUrl,
                          String resultSummary, String errorMessage, OffsetDateTime createdAt, OffsetDateTime finishedAt,
                          String sourceUrl, UUID repositoryId, UUID retryOfRunId, int resumeFromStep,
                          UUID targetRunnerId, String targetRunnerName, boolean allowFallback) {}
    public record EventView(long id, Integer stepIndex, String level, String kind, String message, OffsetDateTime createdAt) {
        static EventView of(AgentRunEvent e) {
            return new EventView(e.getId(), e.getStepIndex(), e.getLevel(), e.getKind(), e.getMessage(), e.getCreatedAt());
        }
    }

    // Runner (agent) API
    public record ClaimRequest(@Size(max = 255) String host) {}
    public record EventInput(Integer stepIndex, @Size(max = 10) String level, @Size(max = 30) String kind,
                             @NotBlank @Size(max = 8000) String message) {}
    public record EventsRequest(@NotNull @Size(min = 1, max = 100) List<@Valid EventInput> events) {}
    public record StepUpdateRequest(@NotBlank @Pattern(regexp = "STARTED|SUCCEEDED|FAILED|SKIPPED") String status,
                                    @Size(max = 8000) String summary) {}
    public record ApprovalRequest(@Size(max = 2000) String message) {}
    public record CommentRequest(@NotBlank @Size(max = 8000) String markdown) {}
    public record StateRequest(@NotBlank @Size(max = 80) String state) {}
    public record PullRequestRequest(@NotBlank @Size(max = 400) String title, @Size(max = 8000) String description,
                                     Boolean draft, @Size(max = 255) @Pattern(regexp = "^[A-Za-z0-9._/-]*$") String targetBranch,
                                     @Size(max = 255) @Pattern(regexp = "^[A-Za-z0-9._/-]*$") String sourceBranch) {}
    public record ResultRequest(@Size(max = 1000) @Pattern(regexp = "^(https://.*)?$") String pullRequestUrl,
                                @Size(max = 8000) String summary,
                                @Size(max = 100) @Pattern(regexp = "^[A-Za-z0-9-]*$") String agentSessionId) {}
    public record CompleteRequest(@NotBlank @Pattern(regexp = "SUCCEEDED|FAILED") String status,
                                  @Size(max = 8000) String summary, @Size(max = 2000) String error,
                                  @Size(max = 1000) @Pattern(regexp = "^(https://.*)?$") String pullRequestUrl) {}
    // PR pipeline and questions
    public record WorkItemContext(String ref, String context) {}
    public record AskRequest(@NotBlank @Size(max = 4000) String question) {}
    public record AnswerRequest(@NotBlank @Size(max = 8000) String answer) {}
    public record QuestionView(UUID id, UUID runId, Integer stepIndex, String question, String answer, boolean answered,
                               OffsetDateTime askedAt, OffsetDateTime answeredAt) {
        static QuestionView of(AgentRunQuestion q) {
            return new QuestionView(q.getId(), q.getRunId(), q.getStepIndex(), q.getQuestion(), q.getAnswer(), q.getAnsweredAt() != null,
                    q.getAskedAt(), q.getAnsweredAt());
        }
    }
    /** The pipeline of a card's pull request: overall status and the runner's snapshot (pipelines with their stages). */
    public record PrPipelineView(UUID runId, UUID ticketId, Long adoWorkItemId, String itemKey, String pullRequestUrl, String status,
                                 OffsetDateTime updatedAt, JsonNode pipelines) {}

    /** Field values to write to the linked Azure DevOps item (reference name → value; rich text in Markdown). */
    public record AdoFieldsRequest(@jakarta.validation.constraints.NotNull java.util.Map<String, Object> fields) {}
}
