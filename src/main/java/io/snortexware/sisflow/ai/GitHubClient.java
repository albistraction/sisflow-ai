package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.snortexware.sisflow.services.SecretCryptoService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;

/**
 * GitHub REST v3 for SERVER git accounts (github.com, or a GitHub Enterprise host listed in github.allowed-hosts).
 * Hosts are allowlisted to avoid SSRF: a user cannot make the server call arbitrary URLs.
 */
@Component
public class GitHubClient {
    private static final int MAX_BODY = 5_000_000;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NEVER).build();
    private final ObjectMapper mapper;
    private final SecretCryptoService crypto;
    private final Set<String> serverHosts = new HashSet<>();

    public GitHubClient(ObjectMapper mapper, SecretCryptoService crypto, @Value("${github.allowed-hosts:}") String extraHosts) {
        this.mapper = mapper;
        this.crypto = crypto;
        serverHosts.add("github.com");
        for (String h : extraHosts.split(",")) if (!h.isBlank()) serverHosts.add(h.trim().toLowerCase(Locale.ROOT));
    }

    public boolean serverCanReach(String host) { return host != null && serverHosts.contains(host.toLowerCase(Locale.ROOT)); }

    public static String apiUrl(String host) {
        return "github.com".equalsIgnoreCase(host) ? "https://api.github.com" : "https://" + host.toLowerCase(Locale.ROOT) + "/api/v3";
    }

    /** Returns the login of the token owner. */
    public String whoami(GitAccount a) {
        return send(a, "GET", "/user", null).path("login").asText(null);
    }

    public List<RemoteRepo> listRepos(GitAccount a) {
        List<RemoteRepo> out = new ArrayList<>();
        for (int page = 1; page <= 10; page++) {
            JsonNode arr = send(a, "GET", "/user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator,organization_member&page=" + page, null);
            if (!arr.isArray() || arr.isEmpty()) break;
            for (JsonNode r : arr) out.add(toRepo(a.getHost(), r));
            if (arr.size() < 100) break;
        }
        return out;
    }

    /** Creates a repository for the user (owner blank or equal to the login) or in an organization. */
    public RemoteRepo createRepo(GitAccount a, String owner, String name, boolean isPrivate, String description) {
        ObjectNode body = mapper.createObjectNode().put("name", name).put("private", isPrivate).put("auto_init", true);
        if (description != null && !description.isBlank()) body.put("description", description);
        String login = a.getLogin() != null ? a.getLogin() : whoami(a);
        String path = owner == null || owner.isBlank() || owner.equalsIgnoreCase(login) ? "/user/repos" : "/orgs/" + enc(owner) + "/repos";
        return toRepo(a.getHost(), send(a, "POST", path, body.toString()));
    }

    public String createPullRequest(GitAccount a, String owner, String repo, String head, String base, String title,
                                    String description, boolean draft) {
        ObjectNode body = mapper.createObjectNode().put("title", title).put("head", head).put("base", base)
                .put("body", description == null ? "" : description).put("draft", draft);
        try {
            return send(a, "POST", "/repos/" + enc(owner) + "/" + enc(repo) + "/pulls", body.toString()).path("html_url").asText();
        } catch (AiException e) {
            // Draft PRs are not available on every plan: retry as a regular PR.
            if (draft && e.getCode().startsWith("GITHUB_VALIDATION")) {
                body.put("draft", false);
                return send(a, "POST", "/repos/" + enc(owner) + "/" + enc(repo) + "/pulls", body.toString()).path("html_url").asText();
            }
            // GitHub answers 404 both for "no such repository" and for "this token may not do that": say which one it is.
            if (e.getCode().equals("GITHUB_NOT_FOUND") || e.getCode().equals("GITHUB_FORBIDDEN"))
                throw new AiException(e.getStatus(), e.getCode() + ": " + whyPullRequestWasRefused(a, owner, repo, base));
            throw e;
        }
    }

    /** Explains a refused pull request by probing what the account's token can see. Never throws. */
    String whyPullRequestWasRefused(GitAccount a, String owner, String repo, String base) {
        String name = owner + "/" + repo;
        String who = a.getLogin() == null ? "da conta Git \"" + a.getName() + "\"" : "da conta Git \"" + a.getName() + "\" (" + a.getLogin() + ")";
        try {
            send(a, "GET", "/repos/" + enc(owner) + "/" + enc(repo), null);
        } catch (AiException probe) {
            if (probe.getCode().equals("GITHUB_FORBIDDEN")) {
                // 403 means GitHub knows the repository and refuses this token: its own message says why (SSO, IP allow list, token policy).
                String said = refusal.get();
                return "o GitHub recusou o token " + who + " em " + name + (said == null || said.isBlank() ? "" : ": \"" + said + "\"")
                        + ". Causas comuns: token clássico não autorizado no SSO da organização (GitHub → Settings → Developer settings →"
                        + " Personal access tokens → Configure SSO → Authorize), organização que só aceita acesso da rede dela (IP allow list)"
                        + " ou que não permite esse tipo de token.";
            }
            return "o token " + who + " não enxerga o repositório " + name + ". Confira o nome do repositório em Repositórios, se o token tem acesso a ele"
                    + " e, em organização com SSO, se o token foi autorizado para a organização.";
        } catch (RuntimeException probe) {
            return "não foi possível abrir o PR em " + name + " com o token " + who + ".";
        }
        try {
            send(a, "GET", "/repos/" + enc(owner) + "/" + enc(repo) + "/branches/" + enc(base), null);
        } catch (AiException probe) {
            return "a branch de destino \"" + base + "\" não existe em " + name + ".";
        } catch (RuntimeException probe) {
            // fall through to the permission explanation
        }
        return "o token " + who + " enxerga " + name + " mas não pode abrir pull requests nele. Em token fine-grained, dê a permissão"
                + " \"Pull requests: Read and write\"; em token clássico, o escopo \"repo\". Depois use \"Tentar novamente\" no run.";
    }

    static RemoteRepo toRepo(String host, JsonNode r) {
        String full = r.path("full_name").asText();
        String slug = (host + "/" + full).toLowerCase(Locale.ROOT);
        return new RemoteRepo(full, r.path("name").asText(), r.path("clone_url").asText(null), r.path("html_url").asText(null),
                r.path("default_branch").asText("main"), r.path("private").asBoolean(false),
                r.path("description").isNull() ? null : r.path("description").asText(null), slug, null, null);
    }

    /** What GitHub said in its last 403 on this thread, for the explanation of a refused pull request. */
    private final ThreadLocal<String> refusal = new ThreadLocal<>();

    private JsonNode send(GitAccount a, String method, String path, String body) {
        if (a.getExecutor() != GitAccount.Executor.SERVER || a.getTokenEncrypted() == null)
            throw new AiException(HttpStatus.CONFLICT, "GIT_ACCOUNT_RUNNER_ONLY");
        if (!serverCanReach(a.getHost())) throw AiException.badRequest("GIT_HOST_NOT_ALLOWED");
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(apiUrl(a.getHost()) + path)).timeout(Duration.ofSeconds(25))
                .header("Authorization", "Bearer " + crypto.decrypt(a.getTokenEncrypted()))
                .header("Accept", "application/vnd.github+json").header("X-GitHub-Api-Version", "2022-11-28")
                .header("User-Agent", "sisflow-ai");
        if (body != null) b.header("Content-Type", "application/json").method(method, HttpRequest.BodyPublishers.ofString(body));
        else b.method(method, HttpRequest.BodyPublishers.noBody());
        try {
            HttpResponse<String> res = http.send(b.build(), HttpResponse.BodyHandlers.ofString());
            String text = res.body() == null ? "" : res.body();
            if (text.length() > MAX_BODY) throw new AiException(HttpStatus.BAD_GATEWAY, "GITHUB_RESPONSE_TOO_LARGE");
            int s = res.statusCode();
            if (s == 401) throw new AiException(HttpStatus.BAD_REQUEST, "GITHUB_UNAUTHORIZED");
            if (s == 403) { refusal.set(message(text)); throw new AiException(HttpStatus.FORBIDDEN, "GITHUB_FORBIDDEN"); }
            if (s == 404) throw new AiException(HttpStatus.NOT_FOUND, "GITHUB_NOT_FOUND");
            if (s == 422) throw new AiException(HttpStatus.BAD_REQUEST, "GITHUB_VALIDATION: " + message(text));
            if (s >= 400) throw new AiException(HttpStatus.BAD_GATEWAY, "GITHUB_ERROR_" + s);
            return text.isBlank() ? mapper.createObjectNode() : mapper.readTree(text);
        } catch (AiException e) {
            throw e;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new AiException(HttpStatus.GATEWAY_TIMEOUT, "GITHUB_TIMEOUT");
        } catch (Exception e) {
            throw new AiException(HttpStatus.BAD_GATEWAY, "GITHUB_UNREACHABLE");
        }
    }

    private String message(String text) {
        try {
            JsonNode n = mapper.readTree(text);
            String m = n.path("errors").path(0).path("message").asText(n.path("message").asText(""));
            return m.substring(0, Math.min(200, m.length()));
        } catch (Exception e) {
            return "";
        }
    }

    private static String enc(String v) { return URLEncoder.encode(v, StandardCharsets.UTF_8).replace("+", "%20"); }
}
