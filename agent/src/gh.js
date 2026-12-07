import { run, which, credentialFor } from "./proc.js";

/** GitHub CLI helpers. The runner acts on GitHub Enterprise (behind a VPN) with the user's own `gh auth login`. */

const ghCmd = () => (process.platform === "win32" ? "gh.exe" : "gh");

/** SISFLOW_NO_GH=1 makes the runner ignore a gh that is installed (it then relies on the GitHub MCP or on SisFlow's token). */
export function hasGh() {
  return process.env.SISFLOW_NO_GH !== "1" && which("gh").length > 0;
}

/** Hosts gh is logged in to (parses `gh auth status`, which prints to stdout or stderr depending on the version). */
export async function ghHosts() {
  if (!hasGh()) return [];
  const res = await run(ghCmd(), ["auth", "status"], { timeoutMs: 30_000 }).catch(() => null);
  if (!res) return [];
  const text = `${res.stdout}\n${res.stderr}`;
  const hosts = new Set();
  for (const m of text.matchAll(/Logged in to ([A-Za-z0-9.-]+)/g)) hosts.add(m[1].toLowerCase());
  return [...hosts];
}

async function gh(args, { host, input, cwd, timeoutMs = 120_000 } = {}) {
  const env = host && host !== "github.com" ? { GH_HOST: host } : {};
  // Token saved in SisFlow for this host: gh logs in with it (no "gh auth login" needed on the machine).
  const token = credentialFor(host || "github.com");
  if (token) Object.assign(env, (host || "github.com") === "github.com" ? { GH_TOKEN: token } : { GH_ENTERPRISE_TOKEN: token });
  const res = await run(ghCmd(), args, { env, input, cwd, timeoutMs });
  if (res.code !== 0) {
    const detail = (res.stderr || res.stdout).trim().slice(0, 1000);
    let hint = "";
    if (/not accessible by (personal access|integration)|403/i.test(detail)) {
      const viaEnv = credentialFor(host || "github.com") ? "do SisFlow (Contas Git)" : process.env.GH_TOKEN ? "GH_TOKEN" : process.env.GITHUB_TOKEN ? "GITHUB_TOKEN" : null;
      hint = viaEnv === "do SisFlow (Contas Git)"
        ? ` — o token do GitHub salvo no SisFlow não tem permissão para isso. Dê "Pull requests: Read and write" e "Contents: Read and write" a ele no GitHub (ou troque o token em Contas Git).`
        : viaEnv
        ? ` — o gh está usando o token da variável de ambiente ${viaEnv}, que não tem permissão para isso. Dê "Pull requests: Read and write" e "Contents: Read and write" ao token no GitHub, ou salve um token em Contas Git no SisFlow.`
        : ` — o login do gh não tem permissão para isso neste repositório. Rode "gh auth refresh -h ${host || "github.com"} -s repo".`;
    }
    throw new Error(`gh ${args[0]} ${args[1] || ""} falhou: ${detail}${hint}`);
  }
  return res.stdout;
}

const REPO_JQ = "{fullName: .full_name, name: .name, cloneUrl: .clone_url, webUrl: .html_url, defaultBranch: .default_branch, private: .private, description: .description}";

/** Repositories the gh user can access on a host (own, collaborator, organization member). */
export async function listRepos(host) {
  const out = await gh(["api", "--hostname", host, "--paginate", "user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator,organization_member",
    "--jq", `.[] | ${REPO_JQ}`], { host, timeoutMs: 5 * 60_000 });
  return out.split(/\r?\n/).filter((l) => l.trim().startsWith("{")).map((l) => JSON.parse(l));
}

/** Creates a repository (in the user's account, or in an organization when owner differs from the login). */
export async function createRepo(host, { owner, name, private: isPrivate = true, description = "" }) {
  const login = (await gh(["api", "--hostname", host, "user", "--jq", ".login"], { host })).trim();
  const path = !owner || owner.toLowerCase() === login.toLowerCase() ? "user/repos" : `orgs/${owner}/repos`;
  const args = ["api", "--hostname", host, "-X", "POST", path, "-f", `name=${name}`, "-F", `private=${isPrivate ? "true" : "false"}`,
    "-F", "auto_init=true", "--jq", REPO_JQ];
  if (description) args.push("-f", `description=${description}`);
  return JSON.parse((await gh(args, { host })).trim());
}

/** Opens a pull request with gh. Retries as a regular PR when drafts are not available. Returns the PR URL. */
export async function createPullRequest({ host, owner, name, head, base, title, body, draft, cwd }) {
  const repo = host === "github.com" ? `${owner}/${name}` : `${host}/${owner}/${name}`;
  const args = ["pr", "create", "--repo", repo, "--head", head, "--base", base, "--title", title, "--body-file", "-"];
  try {
    const out = await gh(draft ? [...args, "--draft"] : args, { host, input: body, cwd });
    return out.trim().split(/\r?\n/).pop();
  } catch (e) {
    if (draft && /draft/i.test(e.message)) return (await gh(args, { host, input: body, cwd })).trim().split(/\r?\n/).pop();
    const existing = e.message.match(/https:\/\/\S+\/pull\/\d+/);
    if (existing) return existing[0]; // "a pull request for branch ... already exists"
    throw e;
  }
}
