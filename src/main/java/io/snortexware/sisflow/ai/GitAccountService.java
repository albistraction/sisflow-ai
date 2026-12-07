package io.snortexware.sisflow.ai;

import io.snortexware.sisflow.services.SecretCryptoService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

/**
 * Git accounts per user. github.com (and GHE hosts in github.allowed-hosts) are SERVER accounts with an encrypted token;
 * any other host is a RUNNER account: the server never calls it, the user's runner does with `gh`.
 */
@Service
public class GitAccountService {
    private final GitAccountRepository accounts;
    private final GitHubClient github;
    private final SecretCryptoService crypto;

    public GitAccountService(GitAccountRepository accounts, GitHubClient github, SecretCryptoService crypto) {
        this.accounts = accounts;
        this.github = github;
        this.crypto = crypto;
    }

    public List<GitAccount> list(UUID tenantId, UUID userId) {
        return accounts.findByTenantIdAndUserIdOrderByCreatedAtAsc(tenantId, userId);
    }

    public GitAccount get(UUID tenantId, UUID userId, UUID id) {
        GitAccount a = accounts.findByIdAndTenantId(id, tenantId).orElseThrow(() -> AiException.notFound("GIT_ACCOUNT"));
        if (!a.getUserId().equals(userId)) throw AiException.notFound("GIT_ACCOUNT");
        return a;
    }

    /** The user's account for a host, if any. */
    public Optional<GitAccount> forHost(UUID tenantId, UUID userId, String host) {
        if (host == null) return Optional.empty();
        return accounts.findFirstByTenantIdAndUserIdAndHostOrderByCreatedAtAsc(tenantId, userId, host.toLowerCase(Locale.ROOT));
    }

    @Transactional(noRollbackFor = AiException.class)
    public GitAccount save(UUID tenantId, UUID userId, UUID id, AiDtos.SaveGitAccountRequest req) {
        String host = normalizeHost(req.host());
        // Several accounts may share a host; the name tells them apart. Saving without an id updates the one with that name.
        String name = req.name() == null || req.name().isBlank() ? defaultName(host) : req.name().trim();
        Optional<GitAccount> sameName = accounts.findFirstByTenantIdAndUserIdAndHostAndNameIgnoreCase(tenantId, userId, host, name);
        GitAccount a = id == null ? sameName.orElseGet(() -> GitAccount.builder().tenantId(tenantId).userId(userId).build())
                : get(tenantId, userId, id);
        if (id != null && sameName.isPresent() && !sameName.get().getId().equals(id)) throw AiException.conflict("GIT_ACCOUNT_NAME_TAKEN");
        a.setHost(host);
        a.setProvider(host.equals("github.com") ? GitAccount.Provider.GITHUB : GitAccount.Provider.GITHUB_ENTERPRISE);
        a.setApiUrl(GitHubClient.apiUrl(host));
        a.setName(name);
        boolean serverReachable = github.serverCanReach(host);
        a.setExecutor(serverReachable ? GitAccount.Executor.SERVER : GitAccount.Executor.RUNNER);
        if (!serverReachable) {
            // Never keep a secret the server cannot use: RUNNER accounts act with the runner's gh login.
            a.setTokenEncrypted(null);
        } else if (req.token() != null && !req.token().isBlank()) {
            a.setTokenEncrypted(crypto.encrypt(req.token().trim()));
        }
        GitAccount saved = accounts.save(a);
        return test(saved);
    }

    /** Creates the RUNNER account for a host found by a runner scan, if the user has none. */
    @Transactional
    public GitAccount ensureForHost(UUID tenantId, UUID userId, String host) {
        String h = normalizeHost(host);
        return forHost(tenantId, userId, h).orElseGet(() -> {
            boolean server = github.serverCanReach(h);
            return accounts.save(GitAccount.builder().tenantId(tenantId).userId(userId).host(h).name(defaultName(h))
                    .provider(h.equals("github.com") ? GitAccount.Provider.GITHUB : GitAccount.Provider.GITHUB_ENTERPRISE)
                    .apiUrl(GitHubClient.apiUrl(h))
                    .executor(server ? GitAccount.Executor.SERVER : GitAccount.Executor.RUNNER)
                    .verified(false).build());
        });
    }

    @Transactional(noRollbackFor = AiException.class)
    public GitAccount test(GitAccount a) {
        if (a.getExecutor() == GitAccount.Executor.RUNNER) {
            a.setVerified(false);
            a.setLastError(null);
            return accounts.save(a);
        }
        if (a.getTokenEncrypted() == null) {
            a.setVerified(false);
            a.setLastError("GITHUB_TOKEN_REQUIRED");
            return accounts.save(a);
        }
        try {
            a.setLogin(github.whoami(a));
            a.setVerified(true);
            a.setLastError(null);
        } catch (AiException e) {
            a.setVerified(false);
            a.setLastError(e.getCode());
        }
        return accounts.save(a);
    }

    @Transactional
    public void delete(UUID tenantId, UUID userId, UUID id) { accounts.delete(get(tenantId, userId, id)); }

    /** SERVER account with a token: the server can call the API for it. */
    public static boolean serverUsable(GitAccount a) {
        return a != null && a.getExecutor() == GitAccount.Executor.SERVER && a.getTokenEncrypted() != null;
    }

    public String decryptToken(GitAccount a) { return a.getTokenEncrypted() == null ? null : crypto.decrypt(a.getTokenEncrypted()); }

    static String normalizeHost(String host) {
        String h = host == null ? "" : host.trim().toLowerCase(Locale.ROOT).replaceFirst("^https?://", "").replaceAll("/.*$", "");
        if (h.equals("api.github.com") || h.equals("www.github.com")) h = "github.com";
        if (!h.matches("^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$")) throw AiException.badRequest("GIT_HOST_INVALID");
        return h;
    }

    private static String defaultName(String host) { return host.equals("github.com") ? "GitHub" : "GitHub Enterprise (" + host + ")"; }
}
