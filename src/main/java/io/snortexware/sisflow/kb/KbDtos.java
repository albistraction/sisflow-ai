package io.snortexware.sisflow.kb;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/** Request and response contracts of the knowledge base (app, runner and public pages). */
public final class KbDtos {
    private KbDtos() {}

    // ── app ─────────────────────────────────────────────────────────────────────────────────────
    public record SpaceView(UUID projectId, String projectName, String projectKey, long documentCount, long pendingExport,
                            String templateId, String gitRoot, boolean publicEnabled, String publicSlug,
                            boolean publicBusinessOnly, boolean publicSchema, boolean publicAll, String publicTitle,
                            String lastSyncCommit, OffsetDateTime lastSyncAt, List<String> repositories) {}

    public record DocumentSummary(UUID id, String path, String title, String docType, String summary, String visibility,
                                  String source, int version, boolean pendingExport, OffsetDateTime updatedAt) {}

    public record DocumentView(UUID id, UUID projectId, String path, String title, String docType, String summary,
                               String visibility, String source, int version, boolean pendingExport, String gitCommit,
                               String content, OffsetDateTime updatedAt) {}

    public record SaveDocumentRequest(
            @NotBlank @Size(max = 300) String path,
            @NotNull @Size(max = KbMarkdown.MAX_CONTENT) String content,
            @Min(1) Integer baseVersion) {}

    public record SettingsRequest(
            Boolean publicEnabled,
            @Pattern(regexp = "^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$", message = "slug: 3 a 60 letras minúsculas, números e hífens") String publicSlug,
            Boolean publicBusinessOnly,
            Boolean publicSchema,
            Boolean publicAll,
            @Size(max = 160) String publicTitle,
            @Pattern(regexp = "^[a-z0-9][a-z0-9-]*/[a-z0-9][a-z0-9-]*@\\d{1,4}$") String templateId,
            @Pattern(regexp = "^[A-Za-z0-9._/-]{1,255}$") String gitRoot) {}

    public record VersionView(int version, String title, String source, UUID authorId, OffsetDateTime createdAt) {}

    public record VersionContent(int version, String title, String content, String source, OffsetDateTime createdAt) {}

    public record SearchHit(UUID projectId, String projectName, UUID documentId, String path, String title, String docType,
                            String summary, String snippet) {}

    public record SchemaView(String databaseName, int version, String adapter, String sourceCommit, int tableCount,
                             String changes, OffsetDateTime createdAt) {}

    public record SchemaResult(String databaseName, int version, String changes, List<String> added, List<String> removed,
                               List<String> changed, int created, int updated, int unchanged, List<String> skipped) {}

    public record InstallResult(List<String> created, List<String> existing) {}

    // ── runner (sync with the repository) ───────────────────────────────────────────────────────
    public record SyncFile(@NotBlank @Size(max = 300) String path, @NotNull @Size(max = KbMarkdown.MAX_CONTENT) String content) {}

    public record SyncPushRequest(
            @Size(max = 64) @Pattern(regexp = "^[0-9a-fA-F]{0,64}$") String commit,
            @NotNull @Size(max = 5000) List<@Valid SyncFile> files,
            Boolean full) {}

    public record SyncPushResult(int created, int updated, int unchanged, int deleted, List<String> conflicts, List<String> invalid) {}

    public record PendingExport(String path, String content, boolean deleted, int version) {}

    public record AckItem(@NotBlank @Size(max = 300) String path, @Min(1) int version) {}

    public record AckRequest(@NotNull @Size(max = 5000) List<@Valid AckItem> items) {}

    public record WriteDocumentRequest(
            @NotBlank @Size(max = 300) String path,
            @NotNull @Size(max = KbMarkdown.MAX_CONTENT) String content,
            @Min(1) Integer baseVersion) {}

    // ── public pages ────────────────────────────────────────────────────────────────────────────
    public record PublicNavItem(String path, String title, String docType) {}

    public record PublicSpace(String title, String projectName, boolean businessOnly, List<PublicNavItem> documents) {}

    public record PublicDocument(String path, String title, String docType, String body, OffsetDateTime updatedAt) {}
}
