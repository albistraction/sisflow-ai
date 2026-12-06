package io.snortexware.sisflow.ai;

import io.snortexware.sisflow.entities.ScmIntegration;

import java.util.Locale;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A repository identified by its git remote. The slug (host/owner/repo, lower case) is the identity shared by the
 * server and the runner (agent/src/repo-ref.js implements the same rules).
 * <ul>
 *   <li>GitHub / GitHub Enterprise: https://host/owner/repo(.git), git@host:owner/repo(.git), ssh://git@host[:port]/owner/repo</li>
 *   <li>Azure Repos: https://[user@]dev.azure.com/org/project/_git/repo, git@ssh.dev.azure.com:v3/org/project/repo,
 *       https://org.visualstudio.com/[DefaultCollection/]project/_git/repo — owner is "org/project"</li>
 * </ul>
 */
public record RepoRef(ScmIntegration.Provider provider, String host, String owner, String name) {
    private static final Pattern SCP = Pattern.compile("^(?:[\\w.-]+@)?([\\w.-]+):(?!//)(.+)$");
    private static final Pattern URL = Pattern.compile("^(?:https?|ssh|git)://(?:[^@/]+@)?([^/:]+)(?::\\d+)?/(.+)$", Pattern.CASE_INSENSITIVE);

    public String slug() { return (host + "/" + owner + "/" + name).toLowerCase(Locale.ROOT); }

    public String fullName() { return owner + "/" + name; }

    public String webUrl() {
        if (provider == ScmIntegration.Provider.AZURE_REPOS) {
            String[] op = owner.split("/", 2);
            return "https://dev.azure.com/" + op[0] + "/" + AdoClient.enc(op[1]) + "/_git/" + AdoClient.enc(name);
        }
        return "https://" + host + "/" + owner + "/" + name;
    }

    public String cloneUrl() { return webUrl() + (provider == ScmIntegration.Provider.AZURE_REPOS ? "" : ".git"); }

    /** ADO organization and project (only for AZURE_REPOS). */
    public String adoOrganization() { return owner.split("/", 2)[0]; }
    public String adoProject() { return owner.split("/", 2)[1]; }

    public static Optional<RepoRef> parse(String remote) {
        if (remote == null) return Optional.empty();
        String value = remote.trim();
        if (value.isEmpty() || value.length() > 1000 || value.chars().anyMatch(Character::isWhitespace)) return Optional.empty();
        String host;
        String path;
        Matcher m = URL.matcher(value);
        if (m.matches()) {
            host = m.group(1);
            path = m.group(2);
        } else {
            Matcher s = SCP.matcher(value);
            if (!s.matches()) return Optional.empty();
            host = s.group(1);
            path = s.group(2);
        }
        host = host.toLowerCase(Locale.ROOT);
        path = path.replaceAll("/+$", "").replaceAll("\\.git$", "");
        String[] parts = path.split("/");
        for (String p : parts) if (p.isBlank() || p.equals("..") || p.equals(".")) return Optional.empty();

        if (host.equals("ssh.dev.azure.com") || host.equals("vs-ssh.visualstudio.com")) {
            // v3/org/project/repo
            if (parts.length != 4 || !parts[0].equalsIgnoreCase("v3")) return Optional.empty();
            return Optional.of(ado(decode(parts[1]), decode(parts[2]), decode(parts[3])));
        }
        if (host.equals("dev.azure.com")) {
            // org/project/_git/repo
            if (parts.length != 4 || !parts[2].equals("_git")) return Optional.empty();
            return Optional.of(ado(decode(parts[0]), decode(parts[1]), decode(parts[3])));
        }
        if (host.endsWith(".visualstudio.com")) {
            String org = host.substring(0, host.length() - ".visualstudio.com".length());
            int git = java.util.Arrays.asList(parts).indexOf("_git");
            if (git < 1 || git != parts.length - 2) return Optional.empty();
            return Optional.of(ado(org, decode(parts[git - 1]), decode(parts[git + 1])));
        }
        if (parts.length != 2) return Optional.empty();
        if (!parts[0].matches("[A-Za-z0-9_.-]+") || !parts[1].matches("[A-Za-z0-9_.-]+")) return Optional.empty();
        ScmIntegration.Provider provider = host.equals("github.com") ? ScmIntegration.Provider.GITHUB : ScmIntegration.Provider.GITHUB_ENTERPRISE;
        return Optional.of(new RepoRef(provider, host, parts[0], parts[1]));
    }

    private static RepoRef ado(String org, String project, String repo) {
        return new RepoRef(ScmIntegration.Provider.AZURE_REPOS, "dev.azure.com", org + "/" + project, repo);
    }

    private static String decode(String v) {
        return java.net.URLDecoder.decode(v.replace("+", "%2B"), java.nio.charset.StandardCharsets.UTF_8);
    }
}
