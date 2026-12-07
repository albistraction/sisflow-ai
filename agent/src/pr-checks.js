import { run, which, credentialFor } from "./proc.js";

/**
 * Reads the pipeline of a pull request on this machine (the one that reaches the Git host) and returns it as
 *   { provider, url, status, pipelines: [{ name, status, url, stages: [{ name, status, url, durationSec }] }] }
 * GitHub / GitHub Enterprise: GitHub Actions runs (jobs become stages), other check runs and commit statuses (Jenkins...), with gh.
 * Azure Repos: the build validation policies of the PR and the stages of each build, with az.
 * status is SUCCESS, FAILED, RUNNING or NONE (the PR has no pipeline).
 */

const SAFE = /^[\w .\-]+$/;

export function parsePrUrl(url) {
  let u;
  try { u = new URL(String(url)); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const parts = u.pathname.split("/").filter(Boolean).map((p) => decodeURIComponent(p));
  const azure = /(^|\.)dev\.azure\.com$/i.test(u.hostname) || /\.visualstudio\.com$/i.test(u.hostname);
  if (azure) {
    const rest = /dev\.azure\.com$/i.test(u.hostname) ? parts : [u.hostname.split(".")[0], ...parts];
    const git = rest.indexOf("_git");
    // {org}/{project}/_git/{repo}/pullrequest/{id}; the project is omitted when it has the repository's name.
    if (git < 1 || rest[git + 2] !== "pullrequest" || !/^\d+$/.test(rest[git + 3] || "")) return null;
    const org = rest[0];
    const repo = rest[git + 1];
    const project = git >= 2 ? rest[git - 1] : repo;
    if (![org, project, repo].every((v) => SAFE.test(v))) return null;
    const orgUrl = /dev\.azure\.com$/i.test(u.hostname) ? `https://dev.azure.com/${org}` : `https://${u.hostname}`;
    return { provider: "AZURE_REPOS", org, orgUrl, project, repo, id: Number(rest[git + 3]) };
  }
  if (parts.length >= 4 && parts[2] === "pull" && /^\d+$/.test(parts[3]) && [parts[0], parts[1]].every((v) => SAFE.test(v))) {
    return { provider: u.hostname.toLowerCase() === "github.com" ? "GITHUB" : "GITHUB_ENTERPRISE", host: u.hostname.toLowerCase(),
      owner: parts[0], repo: parts[1], number: Number(parts[3]) };
  }
  return null;
}

/** Overall status from the stages: one failure fails it, anything still going keeps it running. */
export function overall(statuses) {
  if (!statuses.length) return "NONE";
  if (statuses.some((s) => s === "FAILED" || s === "CANCELED")) return "FAILED";
  if (statuses.some((s) => s === "RUNNING" || s === "PENDING")) return "RUNNING";
  return "SUCCESS";
}

const seconds = (from, to) => {
  const a = Date.parse(from), b = Date.parse(to);
  return Number.isFinite(a) && Number.isFinite(b) && b >= a ? Math.round((b - a) / 1000) : undefined;
};

function githubStatus(status, conclusion) {
  const s = String(status || "").toLowerCase();
  if (s !== "completed") return s === "in_progress" ? "RUNNING" : "PENDING";
  switch (String(conclusion || "").toLowerCase()) {
    case "success": case "neutral": return "SUCCESS";
    case "skipped": return "SKIPPED";
    case "cancelled": return "CANCELED";
    default: return "FAILED"; // failure, timed_out, action_required, startup_failure, stale
  }
}

const pipeline = (name, url, stages) => ({ name, url, status: overall(stages.map((s) => s.status)), stages });

async function github(ref, exec) {
  const api = async (path) => {
    const args = ["api", ...(ref.host === "github.com" ? [] : ["--hostname", ref.host]), path];
    const res = await exec("gh", args, { host: ref.host });
    if (res.code !== 0) { const e = new Error((res.stderr || res.stdout || "").trim().slice(0, 500)); e.code = res.code; throw e; }
    return JSON.parse(res.stdout);
  };
  const optional = (p) => api(p).catch(() => null);
  const repo = `repos/${ref.owner}/${ref.repo}`;
  const sha = (await api(`${repo}/pulls/${ref.number}`)).head?.sha;
  if (!sha) throw new Error("O GitHub não informou o commit do PR.");
  const pipelines = [];

  // GitHub Actions: one pipeline per workflow run, its jobs are the stages.
  const runs = (await optional(`${repo}/actions/runs?head_sha=${sha}&per_page=20`))?.workflow_runs || [];
  const latest = new Map(); // a re-run replaces the earlier attempt of the same workflow
  for (const r of runs) if (!latest.has(r.workflow_id) || r.run_number > latest.get(r.workflow_id).run_number) latest.set(r.workflow_id, r);
  for (const r of [...latest.values()].slice(0, 10)) {
    const jobs = (await optional(`${repo}/actions/runs/${r.id}/jobs?per_page=60`))?.jobs || [];
    const stages = jobs.length
      ? jobs.map((j) => ({ name: j.name, status: githubStatus(j.status, j.conclusion), url: j.html_url, durationSec: seconds(j.started_at, j.completed_at) }))
      : [{ name: r.name || "workflow", status: githubStatus(r.status, r.conclusion), url: r.html_url }];
    pipelines.push(pipeline(r.name || "GitHub Actions", r.html_url, stages));
  }

  // Checks from other apps (not Actions, already listed above), grouped by the app that reported them.
  const checks = (await optional(`${repo}/commits/${sha}/check-runs?per_page=100`))?.check_runs || [];
  const byApp = new Map();
  for (const c of checks) {
    if (c.app?.slug === "github-actions") continue;
    const app = c.app?.name || "Checks";
    if (!byApp.has(app)) byApp.set(app, []);
    byApp.get(app).push({ name: c.name, status: githubStatus(c.status, c.conclusion), url: c.html_url || c.details_url, durationSec: seconds(c.started_at, c.completed_at) });
  }
  for (const [app, stages] of byApp) pipelines.push(pipeline(app, undefined, stages));

  // Commit statuses: how Jenkins and most external CI report to GitHub. One stage per context.
  const statuses = (await optional(`${repo}/commits/${sha}/status?per_page=100`))?.statuses || [];
  if (statuses.length) {
    const map = { success: "SUCCESS", failure: "FAILED", error: "FAILED", pending: "RUNNING" };
    pipelines.push(pipeline("Status checks", undefined, statuses.map((s) => ({ name: s.context, status: map[s.state] || "PENDING", url: s.target_url }))));
  }
  return pipelines;
}

function azureStatus(state, result) {
  const s = String(state || "").toLowerCase();
  if (s === "inprogress") return "RUNNING";
  if (s !== "completed") return "PENDING";
  switch (String(result || "").toLowerCase()) {
    case "succeeded": case "succeededwithissues": return "SUCCESS";
    case "skipped": return "SKIPPED";
    case "canceled": case "abandoned": return "CANCELED";
    default: return "FAILED";
  }
}

async function azure(ref, exec) {
  const az = async (args) => {
    const res = await exec("az", [...args, "--organization", ref.orgUrl, "--output", "json"], {});
    if (res.code !== 0) { const e = new Error((res.stderr || res.stdout || "").trim().slice(0, 500)); e.code = res.code; throw e; }
    return JSON.parse(res.stdout || "null");
  };
  const evaluations = (await az(["repos", "pr", "policy", "list", "--id", String(ref.id), "--detect", "false"])) || [];
  const policy = { approved: "SUCCESS", rejected: "FAILED", broken: "FAILED", running: "RUNNING", queued: "PENDING", notapplicable: "SKIPPED" };
  const pipelines = [];
  for (const e of evaluations) {
    if (!/build/i.test(e.configuration?.type?.displayName || "")) continue; // reviewers, comments, work items... are not pipelines
    const name = e.configuration?.settings?.displayName || e.context?.buildDefinitionName || "Build";
    const buildId = e.context?.buildId;
    const url = buildId ? `${ref.orgUrl}/${encodeURIComponent(ref.project)}/_build/results?buildId=${buildId}` : undefined;
    let stages = [];
    if (buildId) {
      const timeline = await az(["devops", "invoke", "--area", "build", "--resource", "timeline", "--route-parameters",
        `project=${ref.project}`, `buildId=${buildId}`, "--api-version", "7.1"]).catch(() => null);
      const records = timeline?.records || [];
      const level = ["Stage", "Phase", "Job"].map((t) => records.filter((r) => r.type === t)).find((l) => l.length) || [];
      stages = level.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((r) => ({ name: r.name, status: azureStatus(r.state, r.result), url, durationSec: seconds(r.startTime, r.finishTime) }));
    }
    if (!stages.length) stages = [{ name, status: policy[String(e.status || "").toLowerCase()] || "PENDING", url }];
    pipelines.push(pipeline(name, url, stages));
  }
  return pipelines;
}

/** REST API address of a GitHub host: api.github.com, or /api/v3 on GitHub Enterprise Server. */
export function githubApiUrl(host, path) {
  const h = String(host || "github.com").toLowerCase();
  return `${h === "github.com" ? "https://api.github.com" : `https://${h}/api/v3`}/${String(path).replace(/^\/+/, "")}`;
}

/** One GET on the GitHub API, answered in the shape of a finished `gh api` process. */
export async function githubApiFetch(host, path, token, fetcher = fetch) {
  try {
    const res = await fetcher(githubApiUrl(host, path), {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "sisflow-agent" },
      signal: AbortSignal.timeout(60_000),
    });
    const text = await res.text();
    return res.ok ? { code: 0, stdout: text, stderr: "" } : { code: 1, stdout: "", stderr: `HTTP ${res.status}: ${text.slice(0, 400)}` };
  } catch (e) {
    return { code: 1, stdout: "", stderr: `GitHub inacessível deste runner: ${e.message}` };
  }
}

/** Runs gh / az the way the rest of the runner does: no shell on POSIX, quoted .cmd shim on Windows, SisFlow's token for gh. */
async function defaultExec(tool, args, { host } = {}) {
  if (!which(tool).length || (tool === "gh" && process.env.SISFLOW_NO_GH === "1")) {
    // No gh on this machine: the token SisFlow sent for the host reads the GitHub API directly.
    const token = tool === "gh" ? credentialFor(host || "github.com") : null;
    if (token && args[0] === "api") return githubApiFetch(host || "github.com", args[args.length - 1], token);
    throw new Error(tool === "gh"
      ? "Sem como ler a pipeline do PR neste runner: não há GitHub CLI (gh) instalado nem token do GitHub salvo no SisFlow para este host"
        + " (Esteira de IA → Configurar → Repositórios → Minhas contas Git)."
      : "Azure CLI (az) não encontrado neste runner; instale com a extensão azure-devops e rode az login para ler a pipeline do PR.");
  }
  const win = process.platform === "win32";
  const env = {};
  if (tool === "gh") {
    const h = host || "github.com";
    if (h !== "github.com") env.GH_HOST = h;
    const token = credentialFor(h);
    if (token) env[h === "github.com" ? "GH_TOKEN" : "GH_ENTERPRISE_TOKEN"] = token;
    return run(win ? "gh.exe" : "gh", args, { env, timeoutMs: 60_000 });
  }
  // az is a .cmd on Windows and needs a shell; every argument was validated by parsePrUrl, quote the ones with spaces.
  return win
    ? run("az.cmd", args.map((a) => (/[\s&|<>^"]/.test(a) ? `"${String(a).replace(/"/g, "")}"` : a)), { shell: true, timeoutMs: 90_000 })
    : run("az", args, { timeoutMs: 90_000 });
}

export async function fetchPrChecks(url, { exec = defaultExec } = {}) {
  const ref = parsePrUrl(url);
  if (!ref) throw new Error(`Não reconheci a URL do pull request: ${String(url).slice(0, 200)}`);
  const pipelines = ref.provider === "AZURE_REPOS" ? await azure(ref, exec) : await github(ref, exec);
  return { provider: ref.provider, url: String(url), status: overall(pipelines.map((p) => p.status)), pipelines };
}

/** One line per pipeline, for run logs and the CLI. */
export function describeChecks(snapshot) {
  const icon = { SUCCESS: "✔", FAILED: "✖", RUNNING: "…", PENDING: "·", SKIPPED: "⤼", CANCELED: "⊘" };
  if (!snapshot.pipelines.length) return "O PR não tem pipeline.";
  return snapshot.pipelines.map((p) => `${icon[p.status] || "·"} ${p.name}: ${p.stages.map((s) => `${icon[s.status] || "·"} ${s.name}`).join(" — ")}`).join("\n");
}
