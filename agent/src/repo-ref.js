/**
 * Parses a git remote into { provider, host, owner, name, slug }. Same rules as the server (ai/RepoRef.java):
 * slug = host/owner/repo in lower case; Azure Repos uses host dev.azure.com and owner "org/project".
 */
export function parseRemote(remote) {
  const value = String(remote || "").trim();
  if (!value || value.length > 1000 || /\s/.test(value)) return null;
  let host;
  let path;
  const url = value.match(/^(?:https?|ssh|git):\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+)$/i);
  if (url) [, host, path] = url;
  else {
    const scp = value.match(/^(?:[\w.-]+@)?([\w.-]+):(?!\/\/)(.+)$/);
    if (!scp) return null;
    [, host, path] = scp;
  }
  host = host.toLowerCase();
  path = path.replace(/\/+$/, "").replace(/\.git$/, "");
  const parts = path.split("/");
  if (parts.some((p) => !p || p === "." || p === "..")) return null;
  const dec = (s) => decodeURIComponent(s);
  const ado = (org, project, repo) => make("AZURE_REPOS", "dev.azure.com", `${org}/${project}`, repo);

  if (host === "ssh.dev.azure.com" || host === "vs-ssh.visualstudio.com") {
    if (parts.length !== 4 || parts[0].toLowerCase() !== "v3") return null;
    return ado(dec(parts[1]), dec(parts[2]), dec(parts[3]));
  }
  if (host === "dev.azure.com") {
    if (parts.length !== 4 || parts[2] !== "_git") return null;
    return ado(dec(parts[0]), dec(parts[1]), dec(parts[3]));
  }
  if (host.endsWith(".visualstudio.com")) {
    const git = parts.indexOf("_git");
    if (git < 1 || git !== parts.length - 2) return null;
    return ado(host.slice(0, -".visualstudio.com".length), dec(parts[git - 1]), dec(parts[git + 1]));
  }
  if (parts.length !== 2 || !/^[A-Za-z0-9_.-]+$/.test(parts[0]) || !/^[A-Za-z0-9_.-]+$/.test(parts[1])) return null;
  return make(host === "github.com" ? "GITHUB" : "GITHUB_ENTERPRISE", host, parts[0], parts[1]);
}

function make(provider, host, owner, name) {
  return { provider, host, owner, name, slug: `${host}/${owner}/${name}`.toLowerCase() };
}
