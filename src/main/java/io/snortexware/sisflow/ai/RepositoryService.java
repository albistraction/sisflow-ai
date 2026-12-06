package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.JsonNode;
import io.snortexware.sisflow.entities.Customer;
import io.snortexware.sisflow.entities.Project;
import io.snortexware.sisflow.entities.ScmIntegration;
import io.snortexware.sisflow.entities.Ticket;
import io.snortexware.sisflow.repositories.*;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * Repositories linked to projects (table scm_integrations), for every provider. Resolves which repository a run uses,
 * links repositories found by a runner scan (creating the project when needed) and lists/creates repositories through
 * the provider API — on the server for SERVER accounts and Azure Repos, through a runner command for RUNNER accounts.
 */
@Slf4j
@Service
public class RepositoryService {
    public static final String VIA_SERVER = "SERVER";
    public static final String VIA_RUNNER = "RUNNER";

    private final ScmIntegrationRepository repos;
    private final ProjectRepository projects;
    private final SystemRepository systems;
    private final CustomerRepository customers;
    private final TenantRepository tenants;
    private final TicketRepository tickets;
    private final AdoConnectionRepository adoConnections;
    private final GitAccountService accounts;
    private final GitHubClient github;
    private final AdoClient ado;
    private final RunnerCommandService commands;
    private final CacheManager cacheManager;
    private final GitAccountRepository accountRepository;

    public RepositoryService(ScmIntegrationRepository repos, ProjectRepository projects, SystemRepository systems,
                             CustomerRepository customers, TenantRepository tenants, TicketRepository tickets,
                             AdoConnectionRepository adoConnections, GitAccountService accounts, GitHubClient github, AdoClient ado,
                             RunnerCommandService commands, CacheManager cacheManager,
                             GitAccountRepository accountRepository) {
        this.repos = repos;
        this.projects = projects;
        this.systems = systems;
        this.customers = customers;
        this.tenants = tenants;
        this.tickets = tickets;
        this.adoConnections = adoConnections;
        this.accounts = accounts;
        this.github = github;
        this.ado = ado;
        this.commands = commands;
        this.cacheManager = cacheManager;
        this.accountRepository = accountRepository;
    }

    // ── Queries ───────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<AiDtos.RepositoryView> list(UUID tenantId, UUID userId) {
        return repos.findByTenantIdOrderByCreatedAtDesc(tenantId).stream().filter(r -> r.getSlug() != null).map(r -> view(r, userId)).toList();
    }

    public ScmIntegration get(UUID tenantId, UUID id) {
        return repos.findByIdAndTenantId(id, tenantId).orElseThrow(() -> AiException.notFound("REPOSITORY"));
    }

    public Optional<ScmIntegration> find(UUID tenantId, UUID id) { return repos.findByIdAndTenantId(id, tenantId); }

    public List<ScmIntegration> forProject(UUID tenantId, UUID projectId) {
        if (projectId == null) return List.of();
        return repos.findByTenantIdAndProjectIdOrderByCreatedAtAsc(tenantId, projectId).stream()
                .filter(r -> r.getSlug() != null && Boolean.TRUE.equals(r.getEnabled())).toList();
    }

    /** The project's default repository (flagged default, else the oldest). */
    public Optional<ScmIntegration> defaultFor(UUID tenantId, UUID projectId) {
        List<ScmIntegration> list = forProject(tenantId, projectId);
        return list.stream().filter(ScmIntegration::isDefault).findFirst().or(() -> list.stream().findFirst());
    }

    /** What the Play dialog shows: the card's project and its repositories. */
    @Transactional(readOnly = true)
    public AiDtos.RunPreview preview(UUID tenantId, UUID userId, UUID ticketId, UUID adoConnectionId) {
        Project project = null;
        if (ticketId != null) {
            Ticket t = tickets.findByIdAndTenantId(ticketId, tenantId).orElseThrow(() -> AiException.notFound("TICKET"));
            project = t.getProject();
        } else if (adoConnectionId != null) {
            AdoConnection c = adoConnections.findByIdAndTenantId(adoConnectionId, tenantId).orElseThrow(() -> AiException.notFound("ADO_CONNECTION"));
            if (c.getProjectId() != null) project = projects.findByIdAndTenantId(c.getProjectId(), tenantId).orElse(null);
        }
        if (project == null) {
            return new AiDtos.RunPreview(null, null, null, List.of(), null, ticketId != null
                    ? "O card não está em um projeto. Mova-o para um projeto com repositório ligado."
                    : "A conexão Azure DevOps não aponta para um projeto do SisFlow. Edite a conexão e escolha o projeto.");
        }
        List<AiDtos.RepositoryView> list = forProject(tenantId, project.getId()).stream().map(r -> view(r, userId)).toList();
        UUID def = defaultFor(tenantId, project.getId()).map(ScmIntegration::getId).orElse(null);
        Customer customer = customerOf(project);
        return new AiDtos.RunPreview(project.getId(), project.getName(), customer == null ? null : customer.getName(), list, def,
                list.isEmpty() ? "O projeto " + project.getName() + " não tem repositório. Ligue um em Esteira de IA → Repositórios "
                        + "ou rode 'sisflow-agent repos scan' na sua máquina." : null);
    }

    // ── Link / update / unlink ────────────────────────────────────────────────

    @Transactional
    public ScmIntegration link(UUID tenantId, UUID userId, AiDtos.LinkRepositoryRequest req) {
        RepoRef ref = RepoRef.parse(req.remoteUrl()).orElseThrow(() -> AiException.badRequest("REPOSITORY_URL_INVALID"));
        Project project = req.projectId() != null ? project(tenantId, req.projectId())
                : Boolean.TRUE.equals(req.createProject()) ? ensureProjectFor(tenantId, resolveCustomer(tenantId, req.customerId()), ref) : null;
        ScmIntegration repo = upsert(tenantId, userId, ref, project, blank(req.defaultBranch()), req.gitAccountId(), req.adoConnectionId(),
                req.remoteUrl(), Boolean.TRUE.equals(req.makeDefault()));
        evictProjectCaches();
        return repo;
    }

    @Transactional
    public ScmIntegration update(UUID tenantId, UUID id, AiDtos.UpdateRepositoryRequest req) {
        ScmIntegration repo = get(tenantId, id);
        if (req.projectId() != null && (repo.getProject() == null || !repo.getProject().getId().equals(req.projectId()))) {
            repo.setProject(project(tenantId, req.projectId()));
            repo.setDefault(false);
        }
        if (blank(req.defaultBranch()) != null) repo.setDefaultBranch(req.defaultBranch().trim());
        repos.save(repo);
        if (Boolean.TRUE.equals(req.makeDefault())) makeDefault(tenantId, repo);
        return repo;
    }

    @Transactional
    public void delete(UUID tenantId, UUID id) { repos.delete(get(tenantId, id)); }

    private void makeDefault(UUID tenantId, ScmIntegration repo) {
        if (repo.getProject() == null) return;
        for (ScmIntegration other : repos.findByTenantIdAndProjectIdOrderByCreatedAtAsc(tenantId, repo.getProject().getId())) {
            boolean should = other.getId().equals(repo.getId());
            if (other.isDefault() != should) { other.setDefault(should); repos.save(other); }
        }
    }

    /** Creates or updates the repository with this slug. Idempotent: scanning twice links once. */
    private ScmIntegration upsert(UUID tenantId, UUID userId, RepoRef ref, Project project, String defaultBranch, UUID gitAccountId,
                                  UUID adoConnectionId, String cloneUrl, boolean makeDefault) {
        ScmIntegration found = repos.findByTenantIdAndSlug(tenantId, ref.slug()).orElse(null);
        final ScmIntegration repo = found != null ? found : ScmIntegration.builder().tenant(tenants.getReferenceById(tenantId)).provider(ref.provider()).host(ref.host())
                    .repositoryOwner(ref.owner()).repositoryName(ref.name()).slug(ref.slug())
                    .cloneUrl(cloneUrl != null && cloneUrl.startsWith("https://") ? cloneUrl : ref.cloneUrl()).webUrl(ref.webUrl())
                    .defaultBranch(defaultBranch == null ? "main" : defaultBranch).enabled(true).build();
        if (found != null && defaultBranch != null && repo.getProject() == null) repo.setDefaultBranch(defaultBranch);
        if (project != null && repo.getProject() == null) repo.setProject(project);
        if (ref.provider() == ScmIntegration.Provider.AZURE_REPOS) {
            if (adoConnectionId != null) repo.setAdoConnectionId(connection(tenantId, adoConnectionId).getId());
            else if (repo.getAdoConnectionId() == null) adoConnectionFor(tenantId, ref).ifPresent(c -> repo.setAdoConnectionId(c.getId()));
        } else if (gitAccountId != null) {
            repo.setGitAccountId(accounts.get(tenantId, userId, gitAccountId).getId());
        } else if (repo.getGitAccountId() == null) {
            accounts.forHost(tenantId, userId, ref.host()).or(() -> ref.provider() == ScmIntegration.Provider.GITHUB_ENTERPRISE
                    ? Optional.of(accounts.ensureForHost(tenantId, userId, ref.host())) : Optional.empty())
                    .ifPresent(a -> repo.setGitAccountId(a.getId()));
        }
        boolean firstOfProject = repo.getProject() != null && forProject(tenantId, repo.getProject().getId()).isEmpty();
        ScmIntegration saved = repos.save(repo);
        if (makeDefault || firstOfProject) makeDefault(tenantId, saved);
        return saved;
    }

    // ── Runner scan ───────────────────────────────────────────────────────────

    /** Links every repository a runner found; a repository not linked yet becomes a project of the token's customer. */
    @Transactional
    public List<AiDtos.ScanResult> scan(AgentToken token, List<AiDtos.ScanEntry> entries) {
        UUID tenantId = token.getTenantId();
        Customer customer = resolveCustomer(tenantId, token.getCustomerId());
        List<AiDtos.ScanResult> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (AiDtos.ScanEntry e : entries) {
            Optional<RepoRef> parsed = RepoRef.parse(e.remoteUrl());
            if (parsed.isEmpty()) {
                out.add(new AiDtos.ScanResult(e.remoteUrl(), null, "INVALID", null, null, null, null, "Remote não reconhecido"));
                continue;
            }
            RepoRef ref = parsed.get();
            if (!seen.add(ref.slug())) continue;
            ScmIntegration existing = repos.findByTenantIdAndSlug(tenantId, ref.slug()).orElse(null);
            if (existing != null && existing.getProject() != null) {
                Project p = existing.getProject();
                out.add(new AiDtos.ScanResult(e.remoteUrl(), ref.slug(), "LINKED", existing.getId(), p.getId(), p.getName(), p.getProjectKey(), null));
                continue;
            }
            Project project = ensureProjectFor(tenantId, customer, ref);
            String branch = blank(e.defaultBranch()) != null && e.defaultBranch().matches("^[A-Za-z0-9._/-]+$") ? e.defaultBranch().trim() : null;
            ScmIntegration repo = upsert(tenantId, token.getUserId(), ref, project, branch, null, null, null, false);
            out.add(new AiDtos.ScanResult(e.remoteUrl(), ref.slug(), "CREATED", repo.getId(), project.getId(), project.getName(),
                    project.getProjectKey(), null));
        }
        evictProjectCaches();
        return out;
    }

    /** Finds the project already named after the repository in the customer, or creates it (system = first of the customer). */
    private Project ensureProjectFor(UUID tenantId, Customer customer, RepoRef ref) {
        String name = ref.name();
        List<io.snortexware.sisflow.entities.System> customerSystems = systems.findByCustomerIdAndCustomer_Tenant_Id(customer.getId(), tenantId);
        Set<UUID> systemIds = new HashSet<>();
        customerSystems.forEach(s -> systemIds.add(s.getId()));
        List<Project> all = projects.findByTenantId(tenantId);
        Optional<Project> same = all.stream().filter(p -> p.getSystem() != null && systemIds.contains(p.getSystem().getId())
                && p.getName().equalsIgnoreCase(name) && forProject(tenantId, p.getId()).isEmpty()).findFirst();
        if (same.isPresent()) return same.get();

        io.snortexware.sisflow.entities.System system = customerSystems.stream()
                .filter(s -> s.getStatus() == io.snortexware.sisflow.entities.System.Status.active).findFirst()
                .orElseGet(() -> systems.save(io.snortexware.sisflow.entities.System.builder().customer(customer).name(customer.getName())
                        .description("Criado pela esteira de IA").status(io.snortexware.sisflow.entities.System.Status.active).build()));
        Set<String> keys = new HashSet<>();
        all.forEach(p -> keys.add(p.getProjectKey()));
        Project.ProjectBuilder b = Project.builder().tenant(tenants.getReferenceById(tenantId)).projectKey(uniqueKey(name, keys))
                .name(name).description("Repositório " + ref.slug()).system(system).status(Project.Status.active);
        if (ref.provider() != ScmIntegration.Provider.AZURE_REPOS) b.githubOwner(ref.owner()).githubRepository(ref.name());
        Project project = projects.save(b.build());
        if (ref.provider() == ScmIntegration.Provider.AZURE_REPOS) {
            // Cards of the matching ADO connection now land in this project.
            adoConnectionFor(tenantId, ref).filter(c -> c.getProjectId() == null).ifPresent(c -> { c.setProjectId(project.getId()); adoConnections.save(c); });
        }
        log.info("AI pipeline: project {} created for repository {}", project.getProjectKey(), ref.slug());
        return project;
    }

    static String uniqueKey(String name, Set<String> taken) {
        String base = name.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", "");
        if (base.isBlank()) base = "REPO";
        base = base.substring(0, Math.min(10, base.length()));
        String key = base;
        for (int i = 2; taken.contains(key); i++) key = base + i;
        return key;
    }

    // ── Remote repositories (list / create) ───────────────────────────────────

    @Transactional
    public AiDtos.RemoteResult remoteRepos(UUID tenantId, UUID userId, UUID gitAccountId, UUID adoConnectionId) {
        if (adoConnectionId != null) return done(markLinked(tenantId, ado.listRepositories(connection(tenantId, adoConnectionId))));
        GitAccount a = accounts.get(tenantId, userId, gitAccountId);
        if (GitAccountService.serverUsable(a)) return done(markLinked(tenantId, github.listRepos(a)));
        if (a.getExecutor() == GitAccount.Executor.SERVER) throw AiException.badRequest("GITHUB_TOKEN_REQUIRED");
        RunnerCommand c = commands.enqueue(tenantId, userId, null, RunnerCommand.Type.LIST_REPOS, a.getHost(), Map.of("host", a.getHost()));
        return pending(c);
    }

    @Transactional
    public AiDtos.RemoteResult createRemote(UUID tenantId, UUID userId, UUID gitAccountId, UUID adoConnectionId, AiDtos.CreateRemoteRepoRequest req) {
        if (req.projectId() != null) project(tenantId, req.projectId());
        if (adoConnectionId != null) {
            RemoteRepo created = ado.createRepository(connection(tenantId, adoConnectionId), req.name());
            return linkCreated(tenantId, userId, created, null, adoConnectionId, req);
        }
        GitAccount a = accounts.get(tenantId, userId, gitAccountId);
        if (GitAccountService.serverUsable(a)) {
            RemoteRepo created = github.createRepo(a, req.owner(), req.name(), req.isPrivate() == null || req.isPrivate(), req.description());
            return linkCreated(tenantId, userId, created, a.getId(), null, req);
        }
        if (a.getExecutor() == GitAccount.Executor.SERVER) throw AiException.badRequest("GITHUB_TOKEN_REQUIRED");
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("host", a.getHost());
        payload.put("name", req.name());
        payload.put("owner", req.owner() == null ? "" : req.owner());
        payload.put("private", req.isPrivate() == null || req.isPrivate());
        payload.put("description", req.description() == null ? "" : req.description());
        payload.put("gitAccountId", a.getId().toString());
        if (req.projectId() != null) payload.put("projectId", req.projectId().toString());
        payload.put("createProject", Boolean.TRUE.equals(req.createProject()));
        if (req.customerId() != null) payload.put("customerId", req.customerId().toString());
        return pending(commands.enqueue(tenantId, userId, null, RunnerCommand.Type.CREATE_REPO, a.getHost(), payload));
    }

    /** Polled by the browser while a runner works on a command. A created repository is linked when the result arrives. */
    @Transactional
    public AiDtos.RemoteResult commandResult(UUID tenantId, UUID userId, UUID commandId) {
        RunnerCommand c = commands.get(tenantId, userId, commandId);
        switch (c.getStatus()) {
            case PENDING, CLAIMED -> { return pending(c); }
            case FAILED, EXPIRED -> { return new AiDtos.RemoteResult(c.getStatus().name(), c.getId(), null, null, null, c.getError()); }
            default -> { }
        }
        JsonNode result = commands.result(c);
        if (c.getType() == RunnerCommand.Type.LIST_REPOS) {
            List<RemoteRepo> list = new ArrayList<>();
            if (result != null) for (JsonNode r : result.path("repos")) list.add(fromRunner(c.getHost(), r));
            return new AiDtos.RemoteResult("DONE", c.getId(), markLinked(tenantId, list), null, null, null);
        }
        RemoteRepo created = result == null ? null : fromRunner(c.getHost(), result.path("repo"));
        if (created == null || created.fullName() == null || created.fullName().isBlank())
            return new AiDtos.RemoteResult("FAILED", c.getId(), null, null, null, "O runner não devolveu o repositório criado.");
        JsonNode p = commands.payload(c);
        AiDtos.CreateRemoteRepoRequest req = new AiDtos.CreateRemoteRepoRequest(created.name(), null, created.isPrivate(), null,
                uuid(p.path("projectId").asText(null)), p.path("createProject").asBoolean(false), uuid(p.path("customerId").asText(null)));
        return linkCreated(tenantId, userId, created, uuid(p.path("gitAccountId").asText(null)), null, req);
    }

    private AiDtos.RemoteResult linkCreated(UUID tenantId, UUID userId, RemoteRepo created, UUID gitAccountId, UUID adoConnectionId,
                                            AiDtos.CreateRemoteRepoRequest req) {
        ScmIntegration linked = null;
        if (req.projectId() != null || Boolean.TRUE.equals(req.createProject())) {
            linked = link(tenantId, userId, new AiDtos.LinkRepositoryRequest(req.projectId(), created.cloneUrl() != null ? created.cloneUrl() : created.webUrl(),
                    gitAccountId, adoConnectionId, created.defaultBranch(), false, req.createProject(), req.customerId()));
        }
        return new AiDtos.RemoteResult("DONE", null, null, created, linked == null ? null : view(linked, userId), null);
    }

    private static RemoteRepo fromRunner(String host, JsonNode r) {
        if (r == null || r.isMissingNode() || r.isNull()) return null;
        String full = r.path("fullName").asText(r.path("nameWithOwner").asText(r.path("full_name").asText("")));
        String name = r.path("name").asText(full.contains("/") ? full.substring(full.indexOf('/') + 1) : full);
        String web = r.path("webUrl").asText(r.path("html_url").asText("https://" + host + "/" + full));
        String clone = r.path("cloneUrl").asText(r.path("clone_url").asText(web + ".git"));
        String branch = r.path("defaultBranch").asText(r.path("default_branch").asText("main"));
        return new RemoteRepo(full, name, clone, web, branch, r.path("private").asBoolean(r.path("isPrivate").asBoolean(true)),
                r.path("description").asText(null), (host + "/" + full).toLowerCase(Locale.ROOT), null, null);
    }

    private List<RemoteRepo> markLinked(UUID tenantId, List<RemoteRepo> list) {
        Map<String, ScmIntegration> bySlug = new HashMap<>();
        for (ScmIntegration r : repos.findByTenantIdOrderByCreatedAtDesc(tenantId)) if (r.getSlug() != null) bySlug.put(r.getSlug(), r);
        return list.stream().map(r -> {
            ScmIntegration s = bySlug.get(r.slug());
            return s == null ? r : r.withLink(s.getId(), s.getProject() == null ? null : s.getProject().getId());
        }).toList();
    }

    private static AiDtos.RemoteResult done(List<RemoteRepo> list) { return new AiDtos.RemoteResult("DONE", null, list, null, null, null); }

    private static AiDtos.RemoteResult pending(RunnerCommand c) {
        return new AiDtos.RemoteResult("PENDING", c.getId(), null, null, null, null);
    }

    // ── Pull request routing ──────────────────────────────────────────────────

    /** Account the server uses for this repository on behalf of a user (the user's own account first). */
    public Optional<GitAccount> accountFor(ScmIntegration repo, UUID tenantId, UUID userId) {
        if (repo.getProvider() == ScmIntegration.Provider.AZURE_REPOS) return Optional.empty();
        Optional<GitAccount> own = accounts.forHost(tenantId, userId, repo.getHost());
        if (own.isPresent() && GitAccountService.serverUsable(own.get())) return own;
        if (repo.getGitAccountId() != null) {
            Optional<GitAccount> linked = accountRepository.findByIdAndTenantId(repo.getGitAccountId(), tenantId);
            if (linked.isPresent() && GitAccountService.serverUsable(linked.get())) return linked;
        }
        return own;
    }

    public Optional<AdoConnection> adoConnectionOf(UUID tenantId, ScmIntegration repo) {
        if (repo.getProvider() != ScmIntegration.Provider.AZURE_REPOS) return Optional.empty();
        if (repo.getAdoConnectionId() != null) {
            Optional<AdoConnection> c = adoConnections.findByIdAndTenantId(repo.getAdoConnectionId(), tenantId);
            if (c.isPresent()) return c;
        }
        return adoConnectionFor(tenantId, new RepoRef(repo.getProvider(), repo.getHost(), repo.getRepositoryOwner(), repo.getRepositoryName()));
    }

    /** SERVER when the server can open the PR (token or ADO PAT), RUNNER when only the runner's gh can. */
    public String pullRequestVia(ScmIntegration repo, UUID tenantId, UUID userId) {
        if (repo.getProvider() == ScmIntegration.Provider.AZURE_REPOS) return adoConnectionOf(tenantId, repo).isPresent() ? VIA_SERVER : null;
        return accountFor(repo, tenantId, userId).filter(GitAccountService::serverUsable).isPresent() ? VIA_SERVER : VIA_RUNNER;
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    public AiDtos.RepositoryView view(ScmIntegration r, UUID userId) {
        UUID tenantId = r.getTenant().getId();
        Project p = r.getProject();
        Customer c = p == null ? null : customerOf(p);
        return new AiDtos.RepositoryView(r.getId(), r.getProvider(), r.getHost(), r.getRepositoryOwner(), r.getRepositoryName(),
                r.getRepositoryOwner() + "/" + r.getRepositoryName(), r.getSlug(), r.getCloneUrl(), r.getWebUrl(), r.getDefaultBranch(),
                r.isDefault(), p == null ? null : p.getId(), p == null ? null : p.getName(), p == null ? null : p.getProjectKey(),
                c == null ? null : c.getId(), c == null ? null : c.getName(), r.getGitAccountId(), r.getAdoConnectionId(),
                pullRequestVia(r, tenantId, userId), r.getCreatedAt());
    }

    public static Customer customerOf(Project p) {
        return p == null || p.getSystem() == null ? null : p.getSystem().getCustomer();
    }

    /** The given customer, or the tenant's oldest customer (the workspace customer created at sign-up). */
    public Customer resolveCustomer(UUID tenantId, UUID customerId) {
        if (customerId != null) return customers.findByIdAndTenant_Id(customerId, tenantId).orElseThrow(() -> AiException.notFound("CUSTOMER"));
        return customers.findByTenant_Id(tenantId).stream()
                .min(Comparator.comparing(Customer::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .orElseThrow(() -> new AiException(HttpStatus.CONFLICT, "CUSTOMER_REQUIRED"));
    }

    private Optional<AdoConnection> adoConnectionFor(UUID tenantId, RepoRef ref) {
        if (ref.provider() != ScmIntegration.Provider.AZURE_REPOS) return Optional.empty();
        String org = ref.adoOrganization().toLowerCase(Locale.ROOT);
        String project = ref.adoProject();
        List<AdoConnection> inOrg = adoConnections.findByTenantIdOrderByCreatedAtDesc(tenantId).stream()
                .filter(c -> organizationOf(c).equals(org)).toList();
        return inOrg.stream().filter(c -> c.getProjectName().equalsIgnoreCase(project)).findFirst().or(() -> inOrg.stream().findFirst());
    }

    static String organizationOf(AdoConnection c) {
        String url = c.getOrganizationUrl().toLowerCase(Locale.ROOT).replaceAll("/+$", "");
        if (url.contains(".visualstudio.com")) return java.net.URI.create(url).getHost().split("\\.")[0];
        return url.substring(url.lastIndexOf('/') + 1);
    }

    private Project project(UUID tenantId, UUID id) {
        return projects.findByIdAndTenantId(id, tenantId).orElseThrow(() -> AiException.notFound("PROJECT"));
    }

    private AdoConnection connection(UUID tenantId, UUID id) {
        return adoConnections.findByIdAndTenantId(id, tenantId).orElseThrow(() -> AiException.notFound("ADO_CONNECTION"));
    }

    private void evictProjectCaches() {
        for (String name : List.of("projects", "systems")) {
            try {
                Cache cache = cacheManager.getCache(name);
                if (cache != null) cache.clear();
            } catch (RuntimeException e) {
                log.warn("Could not clear cache {}: {}", name, e.getMessage());
            }
        }
    }

    private static UUID uuid(String v) {
        try { return v == null || v.isBlank() ? null : UUID.fromString(v); } catch (IllegalArgumentException e) { return null; }
    }

    private static String blank(String v) { return v == null || v.isBlank() ? null : v.trim(); }
}
