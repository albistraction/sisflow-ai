package io.snortexware.sisflow.kb;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.snortexware.sisflow.ai.AiException;
import io.snortexware.sisflow.ai.RepositoryService;
import io.snortexware.sisflow.entities.Customer;
import io.snortexware.sisflow.entities.Project;
import io.snortexware.sisflow.repositories.ProjectRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.*;

/**
 * Knowledge base of the projects. Every lookup is scoped by tenant (and, for runner tokens bound to a customer,
 * by that customer): a project of another tenant or customer is simply "not found".
 */
@Service
public class KbService {
    private final KbSpaceRepository spaces;
    private final KbDocumentRepository documents;
    private final KbDocumentVersionRepository versions;
    private final KbSchemaRepository schemas;
    private final ProjectRepository projects;
    private final RepositoryService repositories;
    private final ObjectMapper mapper;

    public KbService(KbSpaceRepository spaces, KbDocumentRepository documents, KbDocumentVersionRepository versions,
                     KbSchemaRepository schemas, ProjectRepository projects, RepositoryService repositories, ObjectMapper mapper) {
        this.spaces = spaces;
        this.documents = documents;
        this.versions = versions;
        this.schemas = schemas;
        this.projects = projects;
        this.repositories = repositories;
        this.mapper = mapper;
    }

    /** Who is asking: the tenant, the user and, for a runner token bound to a customer, that customer. */
    public record Caller(UUID tenantId, UUID userId, UUID customerScope) {}

    // ── projects and spaces ─────────────────────────────────────────────────────────────────────
    Project project(Caller c, UUID projectId) {
        Project p = projects.findByIdAndTenantId(projectId, c.tenantId()).orElseThrow(() -> AiException.notFound("PROJECT"));
        if (c.customerScope() != null) {
            Customer customer = RepositoryService.customerOf(p);
            if (customer == null || !c.customerScope().equals(customer.getId())) throw AiException.notFound("PROJECT");
        }
        return p;
    }

    private Optional<KbSpace> findSpace(Caller c, UUID projectId) {
        project(c, projectId);
        return spaces.findByTenantIdAndProjectId(c.tenantId(), projectId);
    }

    private KbSpace space(Caller c, UUID projectId) {
        project(c, projectId);
        return spaces.findByTenantIdAndProjectId(c.tenantId(), projectId)
                .orElseGet(() -> spaces.save(KbSpace.builder().tenantId(c.tenantId()).projectId(projectId).build()));
    }

    @Transactional(readOnly = true)
    public List<KbDtos.SpaceView> listSpaces(Caller c) {
        Map<UUID, KbSpace> byProject = new HashMap<>();
        for (KbSpace s : spaces.findByTenantId(c.tenantId())) byProject.put(s.getProjectId(), s);
        List<KbDtos.SpaceView> out = new ArrayList<>();
        for (Project p : projects.findByTenantId(c.tenantId())) {
            if (p.getStatus() == Project.Status.archived) continue;
            if (c.customerScope() != null) {
                Customer customer = RepositoryService.customerOf(p);
                if (customer == null || !c.customerScope().equals(customer.getId())) continue;
            }
            out.add(view(c, p, byProject.get(p.getId())));
        }
        out.sort(Comparator.comparing(KbDtos.SpaceView::projectName, String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    @Transactional(readOnly = true)
    public KbDtos.SpaceView getSpace(Caller c, UUID projectId) {
        Project p = project(c, projectId);
        return view(c, p, spaces.findByTenantIdAndProjectId(c.tenantId(), projectId).orElse(null));
    }

    private KbDtos.SpaceView view(Caller c, Project p, KbSpace s) {
        List<String> repos = repositories.forProject(c.tenantId(), p.getId()).stream().map(r -> r.getSlug()).toList();
        long count = s == null ? 0 : documents.countByTenantIdAndSpaceIdAndDeletedFalse(c.tenantId(), s.getId());
        long pending = s == null ? 0 : documents.findByTenantIdAndSpaceIdAndPendingExportTrueOrderByPathAsc(c.tenantId(), s.getId()).size();
        KbSpace d = s != null ? s : KbSpace.builder().build();
        return new KbDtos.SpaceView(p.getId(), p.getName(), p.getProjectKey(), count, pending, d.getTemplateId(), d.getGitRoot(),
                d.isPublicEnabled(), d.getPublicSlug(), d.isPublicBusinessOnly(), d.isPublicSchema(), d.isPublicAll(), d.getPublicTitle(),
                d.getLastSyncCommit(), d.getLastSyncAt(), repos);
    }

    @Transactional
    public KbDtos.SpaceView updateSettings(Caller c, UUID projectId, KbDtos.SettingsRequest req) {
        KbSpace s = space(c, projectId);
        if (req.publicSlug() != null && !req.publicSlug().equals(s.getPublicSlug())) {
            spaces.findByPublicSlug(req.publicSlug()).filter(o -> !o.getId().equals(s.getId()))
                    .ifPresent(o -> { throw AiException.conflict("KB_PUBLIC_SLUG_TAKEN"); });
            s.setPublicSlug(req.publicSlug());
        }
        if (req.publicEnabled() != null) {
            if (req.publicEnabled() && s.getPublicSlug() == null) throw AiException.badRequest("KB_PUBLIC_SLUG_REQUIRED");
            s.setPublicEnabled(req.publicEnabled());
        }
        if (req.publicBusinessOnly() != null) s.setPublicBusinessOnly(req.publicBusinessOnly());
        if (req.publicSchema() != null) s.setPublicSchema(req.publicSchema());
        if (req.publicAll() != null) s.setPublicAll(req.publicAll());
        if (req.publicTitle() != null) s.setPublicTitle(req.publicTitle().isBlank() ? null : req.publicTitle().trim());
        if (req.templateId() != null) s.setTemplateId(req.templateId());
        if (req.gitRoot() != null) {
            String root = req.gitRoot().replaceAll("^/+|/+$", "");
            if (root.isEmpty() || root.contains("..")) throw AiException.badRequest("KB_GIT_ROOT_INVALID");
            s.setGitRoot(root);
        }
        spaces.save(s);
        return getSpace(c, projectId);
    }

    // ── documents ───────────────────────────────────────────────────────────────────────────────
    @Transactional(readOnly = true)
    public List<KbDtos.DocumentSummary> listDocuments(Caller c, UUID projectId) {
        return findSpace(c, projectId).map(s -> documents.findByTenantIdAndSpaceIdAndDeletedFalseOrderByPathAsc(c.tenantId(), s.getId())
                .stream().map(KbService::summary).toList()).orElse(List.of());
    }

    @Transactional(readOnly = true)
    public KbDtos.DocumentView getDocument(Caller c, UUID projectId, UUID documentId) {
        KbSpace s = findSpace(c, projectId).orElseThrow(() -> AiException.notFound("KB_DOCUMENT"));
        KbDocument d = documents.findByIdAndTenantIdAndSpaceId(documentId, c.tenantId(), s.getId())
                .filter(x -> !x.isDeleted()).orElseThrow(() -> AiException.notFound("KB_DOCUMENT"));
        return view(projectId, d);
    }

    @Transactional(readOnly = true)
    public KbDtos.DocumentView getDocumentByPath(Caller c, UUID projectId, String rawPath) {
        String path = requirePath(rawPath);
        KbSpace s = findSpace(c, projectId).orElseThrow(() -> AiException.notFound("KB_DOCUMENT"));
        KbDocument d = documents.findByTenantIdAndSpaceIdAndPath(c.tenantId(), s.getId(), path)
                .filter(x -> !x.isDeleted()).orElseThrow(() -> AiException.notFound("KB_DOCUMENT"));
        return view(projectId, d);
    }

    /**
     * Creates or updates the document at a path. baseVersion is the version the editor started from: if someone
     * saved in between, the save is refused (409) instead of silently overwriting. Edits made here must still go
     * back to Git, so they are marked pendingExport.
     */
    @Transactional
    public KbDtos.DocumentView save(Caller c, UUID projectId, String rawPath, String content, Integer baseVersion, String source) {
        String path = requirePath(rawPath);
        KbSpace s = space(c, projectId);
        KbDocument d = documents.findByTenantIdAndSpaceIdAndPath(c.tenantId(), s.getId(), path).orElse(null);
        if (d != null && !d.isDeleted() && baseVersion != null && baseVersion != d.getVersion())
            throw AiException.conflict("KB_DOCUMENT_CONFLICT");
        if (d != null && !d.isDeleted() && baseVersion == null && "manual".equals(source))
            throw AiException.conflict("KB_DOCUMENT_EXISTS");
        d = write(c, s, d, path, content, source);
        d.setPendingExport(!Objects.equals(d.getGitHash(), KbMarkdown.sha256(content)));
        return view(projectId, documents.save(d));
    }

    @Transactional
    public void delete(Caller c, UUID projectId, UUID documentId) {
        KbSpace s = findSpace(c, projectId).orElseThrow(() -> AiException.notFound("KB_DOCUMENT"));
        KbDocument d = documents.findByIdAndTenantIdAndSpaceId(documentId, c.tenantId(), s.getId())
                .filter(x -> !x.isDeleted()).orElseThrow(() -> AiException.notFound("KB_DOCUMENT"));
        snapshot(d);
        d.setDeleted(true);
        d.setVersion(d.getVersion() + 1);
        d.setPendingExport(d.getGitHash() != null); // only a file that exists in Git has to be removed there
        d.setUpdatedBy(c.userId());
        d.setUpdatedAt(OffsetDateTime.now());
        documents.save(d);
    }

    @Transactional(readOnly = true)
    public List<KbDtos.VersionView> history(Caller c, UUID projectId, UUID documentId) {
        KbDocument d = docOf(c, projectId, documentId);
        return versions.findTop50ByTenantIdAndDocumentIdOrderByVersionDesc(c.tenantId(), d.getId()).stream()
                .map(v -> new KbDtos.VersionView(v.getVersion(), v.getTitle(), v.getSource(), v.getAuthorId(), v.getCreatedAt())).toList();
    }

    @Transactional(readOnly = true)
    public KbDtos.VersionContent version(Caller c, UUID projectId, UUID documentId, int version) {
        KbDocument d = docOf(c, projectId, documentId);
        KbDocumentVersion v = versions.findByTenantIdAndDocumentIdAndVersion(c.tenantId(), d.getId(), version)
                .orElseThrow(() -> AiException.notFound("KB_VERSION"));
        return new KbDtos.VersionContent(v.getVersion(), v.getTitle(), v.getContent(), v.getSource(), v.getCreatedAt());
    }

    private KbDocument docOf(Caller c, UUID projectId, UUID documentId) {
        KbSpace s = findSpace(c, projectId).orElseThrow(() -> AiException.notFound("KB_DOCUMENT"));
        return documents.findByIdAndTenantIdAndSpaceId(documentId, c.tenantId(), s.getId()).orElseThrow(() -> AiException.notFound("KB_DOCUMENT"));
    }

    /** Applies new content to a document (new or existing), keeping the previous content as a version. */
    private KbDocument write(Caller c, KbSpace s, KbDocument d, String path, String content, String source) {
        if (content.length() > KbMarkdown.MAX_CONTENT) throw AiException.badRequest("KB_DOCUMENT_TOO_LARGE");
        KbMarkdown.Parsed parsed = KbMarkdown.parse(content);
        if (d == null) {
            d = KbDocument.builder().tenantId(c.tenantId()).spaceId(s.getId()).path(path).version(1).build();
        } else {
            if (!d.isDeleted() && d.getContent().equals(content)) return d;
            snapshot(d);
            d.setVersion(d.getVersion() + 1);
            d.setDeleted(false);
        }
        d.setContent(content);
        d.setTitle(KbMarkdown.title(parsed, path));
        d.setSummary(KbMarkdown.summary(parsed));
        String type = KbMarkdown.metaString(parsed.meta(), "type");
        d.setDocType(type == null || type.isBlank() ? null : KbMarkdown.clip(type, 40));
        d.setVisibility(KbMarkdown.visibility(parsed));
        d.setSource(source);
        d.setUpdatedBy(c.userId());
        d.setUpdatedAt(OffsetDateTime.now());
        return d;
    }

    private void snapshot(KbDocument d) {
        if (d.getId() == null) return;
        versions.save(KbDocumentVersion.builder().tenantId(d.getTenantId()).documentId(d.getId()).version(d.getVersion())
                .title(d.getTitle()).content(d.getContent()).source(d.getSource()).authorId(d.getUpdatedBy()).build());
    }

    private static String requirePath(String raw) {
        String path = KbMarkdown.normalizePath(raw);
        if (path == null) throw AiException.badRequest("KB_PATH_INVALID");
        return path;
    }

    // ── search ──────────────────────────────────────────────────────────────────────────────────
    @Transactional(readOnly = true)
    public List<KbDtos.SearchHit> search(Caller c, UUID projectId, String query, int limit) {
        String trimmed = query == null ? "" : query.trim();
        if (trimmed.length() < 2) throw AiException.badRequest("KB_QUERY_TOO_SHORT");
        final String q = trimmed.length() > 200 ? trimmed.substring(0, 200) : trimmed;
        Map<UUID, Project> projectBySpace = new HashMap<>();
        if (projectId != null) {
            Project p = project(c, projectId);
            spaces.findByTenantIdAndProjectId(c.tenantId(), projectId).ifPresent(s -> projectBySpace.put(s.getId(), p));
        } else {
            Set<UUID> visible = new HashSet<>();
            for (KbDtos.SpaceView v : listSpaces(c)) visible.add(v.projectId());
            for (KbSpace s : spaces.findByTenantId(c.tenantId()))
                if (visible.contains(s.getProjectId())) projects.findByIdAndTenantId(s.getProjectId(), c.tenantId()).ifPresent(p -> projectBySpace.put(s.getId(), p));
        }
        if (projectBySpace.isEmpty()) return List.of();
        String like = "%" + q.toLowerCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        return documents.search(c.tenantId(), new ArrayList<>(projectBySpace.keySet()), like, PageRequest.of(0, Math.max(1, Math.min(limit, 50))))
                .stream().map(d -> {
                    Project p = projectBySpace.get(d.getSpaceId());
                    return new KbDtos.SearchHit(p.getId(), p.getName(), d.getId(), d.getPath(), d.getTitle(), d.getDocType(), d.getSummary(), snippet(d.getContent(), q));
                }).toList();
    }

    static String snippet(String content, String q) {
        String body = KbMarkdown.parse(content).body();
        int i = body.toLowerCase(Locale.ROOT).indexOf(q.toLowerCase(Locale.ROOT));
        if (i < 0) return null;
        int from = Math.max(0, i - 90), to = Math.min(body.length(), i + q.length() + 90);
        return (from > 0 ? "…" : "") + body.substring(from, to).replaceAll("\\s+", " ").trim() + (to < body.length() ? "…" : "");
    }

    // ── sync with the repository (runner) ───────────────────────────────────────────────────────
    /**
     * Mirrors the files of the repository's KB folder. A document edited in the app and not yet exported is never
     * overwritten by Git: it is reported as a conflict for a person to resolve. With full=true, documents that came
     * from Git and are no longer in the list are marked deleted.
     */
    @Transactional
    public KbDtos.SyncPushResult syncPush(Caller c, UUID projectId, KbDtos.SyncPushRequest req) {
        KbSpace s = space(c, projectId);
        int created = 0, updated = 0, unchanged = 0, deleted = 0;
        List<String> conflicts = new ArrayList<>(), invalid = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        String commit = req.commit() == null || req.commit().isBlank() ? null : req.commit().toLowerCase(Locale.ROOT);
        for (KbDtos.SyncFile f : req.files()) {
            String path = KbMarkdown.normalizePath(f.path());
            if (path == null || !seen.add(path)) { invalid.add(f.path()); continue; }
            String hash = KbMarkdown.sha256(f.content());
            KbDocument d = documents.findByTenantIdAndSpaceIdAndPath(c.tenantId(), s.getId(), path).orElse(null);
            if (d != null && hash.equals(d.getGitHash()) && !d.isDeleted()) { unchanged++; continue; }
            String content = f.content();
            String source = "git";
            if (d != null && !d.isDeleted() && d.isPendingExport() && !d.getContent().equals(content)) {
                // A person's edit made here and not exported yet is never overwritten by Git.
                if (!"schema".equals(d.getSource())) { conflicts.add(path); continue; }
                // Only the generated block is pending (schema upload): Git keeps the people's text around it, and
                // the newest generated block stays. Without this, text written in the repository was lost.
                String merged = KbSchemaDocs.merge(content, d.getContent());
                if (merged != null && !merged.equals(content)) { content = merged; source = "schema"; }
            }
            boolean isNew = d == null || d.isDeleted();
            d = write(c, s, d, path, content, source);
            d.setGitHash(hash);
            d.setGitCommit(commit);
            d.setPendingExport(!content.equals(f.content()));
            documents.save(d);
            if (isNew) created++; else updated++;
        }
        if (Boolean.TRUE.equals(req.full())) {
            for (KbDocument d : documents.findByTenantIdAndSpaceIdAndDeletedFalseOrderByPathAsc(c.tenantId(), s.getId())) {
                if (seen.contains(d.getPath()) || d.getGitHash() == null || d.isPendingExport()) continue;
                snapshot(d);
                d.setDeleted(true);
                d.setVersion(d.getVersion() + 1);
                d.setGitHash(null);
                d.setSource("git");
                d.setUpdatedAt(OffsetDateTime.now());
                documents.save(d);
                deleted++;
            }
        }
        s.setLastSyncCommit(commit);
        s.setLastSyncAt(OffsetDateTime.now());
        spaces.save(s);
        return new KbDtos.SyncPushResult(created, updated, unchanged, deleted, conflicts, invalid);
    }

    @Transactional(readOnly = true)
    public List<KbDtos.PendingExport> pending(Caller c, UUID projectId) {
        return findSpace(c, projectId).map(s -> documents.findByTenantIdAndSpaceIdAndPendingExportTrueOrderByPathAsc(c.tenantId(), s.getId())
                .stream().map(d -> new KbDtos.PendingExport(d.getPath(), d.isDeleted() ? null : d.getContent(), d.isDeleted(), d.getVersion())).toList())
                .orElse(List.of());
    }

    /** The runner wrote these versions to the repository: they are now what Git has. */
    @Transactional
    public int ack(Caller c, UUID projectId, KbDtos.AckRequest req) {
        KbSpace s = findSpace(c, projectId).orElseThrow(() -> AiException.notFound("KB_SPACE"));
        int n = 0;
        for (KbDtos.AckItem item : req.items()) {
            String path = KbMarkdown.normalizePath(item.path());
            if (path == null) continue;
            Optional<KbDocument> found = documents.findByTenantIdAndSpaceIdAndPath(c.tenantId(), s.getId(), path);
            if (found.isEmpty() || found.get().getVersion() != item.version() || !found.get().isPendingExport()) continue;
            KbDocument d = found.get();
            d.setPendingExport(false);
            d.setGitHash(d.isDeleted() ? null : KbMarkdown.sha256(d.getContent()));
            documents.save(d);
            n++;
        }
        return n;
    }

    // ── schema ──────────────────────────────────────────────────────────────────────────────────
    @Transactional
    public List<KbDtos.SchemaResult> uploadSchema(Caller c, UUID projectId, JsonNode root) {
        List<String> errors = KbSchemaDocs.validate(root);
        if (!errors.isEmpty()) throw new AiException(org.springframework.http.HttpStatus.BAD_REQUEST, "KB_SCHEMA_INVALID", errors);
        KbSpace s = space(c, projectId);
        String adapter = KbMarkdown.clip(root.path("source").path("adapter").asText(), 160);
        String commit = root.path("source").path("commit").asText("");
        List<KbDtos.SchemaResult> results = new ArrayList<>();
        for (JsonNode db : root.path("databases")) {
            String name = db.path("name").asText();
            Optional<KbSchema> previous = schemas.findFirstByTenantIdAndSpaceIdAndDatabaseNameOrderByVersionDesc(c.tenantId(), s.getId(), name);
            JsonNode prevDb = previous.map(p -> read(p.getContent())).orElse(null);
            KbSchemaDocs.Changes changes = KbSchemaDocs.diff(prevDb, db);
            int version = previous.map(p -> p.getVersion() + 1).orElse(1);
            String json;
            try { json = mapper.writeValueAsString(db); } catch (Exception e) { throw AiException.badRequest("KB_SCHEMA_INVALID"); }
            if (previous.isEmpty() || !changes.isEmpty() || !previous.get().getContent().equals(json)) {
                schemas.save(KbSchema.builder().tenantId(c.tenantId()).spaceId(s.getId()).databaseName(name).version(version)
                        .adapter(adapter).sourceCommit(commit.matches("[0-9a-fA-F]{7,64}") ? commit : null).content(json)
                        .tableCount(db.path("tables").size()).changes(changes.describe()).uploadedBy(c.userId()).build());
            } else version = previous.get().getVersion();
            int created = 0, updated = 0, unchanged = 0;
            List<String> skipped = new ArrayList<>();
            for (KbSchemaDocs.Doc doc : KbSchemaDocs.render(db)) {
                KbDocument d = documents.findByTenantIdAndSpaceIdAndPath(c.tenantId(), s.getId(), doc.path()).orElse(null);
                String content = doc.content();
                if (d != null && !d.isDeleted()) {
                    String merged = KbSchemaDocs.merge(d.getContent(), doc.content());
                    if (merged == null) { skipped.add(doc.path()); continue; }
                    if (merged.equals(d.getContent())) { unchanged++; continue; }
                    content = merged;
                    updated++;
                } else created++;
                d = write(c, s, d, doc.path(), content, "schema");
                d.setPendingExport(!Objects.equals(d.getGitHash(), KbMarkdown.sha256(content)));
                documents.save(d);
            }
            results.add(new KbDtos.SchemaResult(name, version, changes.describe(), changes.added(), changes.removed(), changes.changed(),
                    created, updated, unchanged, skipped));
        }
        return results;
    }

    @Transactional(readOnly = true)
    public List<KbDtos.SchemaView> schemas(Caller c, UUID projectId) {
        return findSpace(c, projectId).map(s -> schemas.findTop100ByTenantIdAndSpaceIdOrderByCreatedAtDesc(c.tenantId(), s.getId()).stream()
                .map(x -> new KbDtos.SchemaView(x.getDatabaseName(), x.getVersion(), x.getAdapter(), x.getSourceCommit(), x.getTableCount(), x.getChanges(), x.getCreatedAt()))
                .toList()).orElse(List.of());
    }

    private JsonNode read(String json) {
        try { return mapper.readTree(json); } catch (Exception e) { return null; }
    }

    // ── public pages ────────────────────────────────────────────────────────────────────────────
    private KbSpace publicSpace(String slug) {
        if (slug == null || !slug.matches("[a-z0-9-]{3,60}")) throw AiException.notFound("KB_PUBLIC");
        return spaces.findByPublicSlug(slug).filter(KbSpace::isPublicEnabled).orElseThrow(() -> AiException.notFound("KB_PUBLIC"));
    }

    private static boolean publicDoc(KbSpace s, KbDocument d) {
        if (d.isDeleted() || (!s.isPublicSchema() && d.getPath().startsWith("database/"))) return false;
        if ("public".equals(d.getVisibility())) return true;
        if (!s.isPublicAll()) return false;
        // Publishing everything still leaves out internal working files (_inventario.md) and explicit visibility: private.
        String file = d.getPath().substring(d.getPath().lastIndexOf('/') + 1);
        return !file.startsWith("_") && !"private".equalsIgnoreCase(KbMarkdown.metaString(KbMarkdown.parse(d.getContent()).meta(), "visibility"));
    }

    @Transactional(readOnly = true)
    public KbDtos.PublicSpace publicSpaceView(String slug) {
        KbSpace s = publicSpace(slug);
        Project p = projects.findByIdAndTenantId(s.getProjectId(), s.getTenantId()).orElseThrow(() -> AiException.notFound("KB_PUBLIC"));
        List<KbDtos.PublicNavItem> nav = documents.findByTenantIdAndSpaceIdAndDeletedFalseOrderByPathAsc(s.getTenantId(), s.getId()).stream()
                .filter(d -> publicDoc(s, d)).map(d -> new KbDtos.PublicNavItem(d.getPath(), d.getTitle(), d.getDocType())).toList();
        return new KbDtos.PublicSpace(s.getPublicTitle() != null ? s.getPublicTitle() : p.getName(), p.getName(), s.isPublicBusinessOnly(), nav);
    }

    @Transactional(readOnly = true)
    public KbDtos.PublicDocument publicDocument(String slug, String rawPath) {
        KbSpace s = publicSpace(slug);
        String path = KbMarkdown.normalizePath(rawPath);
        if (path == null) throw AiException.notFound("KB_PUBLIC");
        KbDocument d = documents.findByTenantIdAndSpaceIdAndPath(s.getTenantId(), s.getId(), path)
                .filter(x -> publicDoc(s, x)).orElseThrow(() -> AiException.notFound("KB_PUBLIC"));
        return new KbDtos.PublicDocument(d.getPath(), d.getTitle(), d.getDocType(), KbMarkdown.publicBody(d.getContent(), s.isPublicBusinessOnly()), d.getUpdatedAt());
    }

    // ── views ───────────────────────────────────────────────────────────────────────────────────
    static KbDtos.DocumentSummary summary(KbDocument d) {
        return new KbDtos.DocumentSummary(d.getId(), d.getPath(), d.getTitle(), d.getDocType(), d.getSummary(), d.getVisibility(),
                d.getSource(), d.getVersion(), d.isPendingExport(), d.getUpdatedAt());
    }

    static KbDtos.DocumentView view(UUID projectId, KbDocument d) {
        return new KbDtos.DocumentView(d.getId(), projectId, d.getPath(), d.getTitle(), d.getDocType(), d.getSummary(), d.getVisibility(),
                d.getSource(), d.getVersion(), d.isPendingExport(), d.getGitCommit(), d.getContent(), d.getUpdatedAt());
    }
}
