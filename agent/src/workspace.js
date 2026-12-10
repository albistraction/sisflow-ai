import fs from "node:fs";
import path from "node:path";
import { git } from "./proc.js";
import { saveConfig, CONFIG_DIR } from "./config.js";
import { findClones } from "./scan.js";
import { parseRemote } from "./repo-ref.js";
import { recordWorkspace } from "./remote.js";

const isClone = (dir) => dir && fs.existsSync(path.join(dir, ".git"));

/** Remembers slug → local folder in ~/.sisflow/agent.json. */
export function rememberClone(config, slug, dir) {
  if (!slug || config.repos[slug] === dir) return;
  config.repos[slug] = dir;
  try { saveConfig(config); } catch { /* read-only config: keep in memory */ }
}

/**
 * Finds (or clones) the local repository for a run, in this order:
 *  1. repos[slug] (mapped by `repos scan`/`repos add` or remembered from an earlier run)
 *  2. repos[<legacy name>] / reposDir/<name> (runs without a linked repository)
 *  3. a clone under scanRoots/reposDir whose origin matches the slug
 *  4. git clone into clonesDir/<host>/<owner>/<repo> (local git credentials)
 */
export async function resolveRepoPath(config, run, log = () => {}) {
  const info = run.repositoryInfo;
  const slug = info?.slug || parseRemote(run.repository || "")?.slug || null;
  const name = run.repository;
  const candidates = [];
  if (slug && config.repos[slug]) candidates.push(config.repos[slug]);
  if (name && config.repos[name]) candidates.push(config.repos[name]);
  if (info?.name && config.repos[info.name]) candidates.push(config.repos[info.name]);
  if (name && config.reposDir && !name.includes("/")) candidates.push(path.join(config.reposDir, name));
  if (!slug && !name && config.defaultRepo) candidates.push(config.repos[config.defaultRepo] || config.defaultRepo);
  for (const c of candidates) {
    if (!isClone(c)) continue;
    if (slug) {
      const origin = await git(c, ["remote", "get-url", "origin"]).catch(() => "");
      const s = parseRemote(origin)?.slug;
      if (s && s !== slug) continue; // mapped folder points elsewhere
      rememberClone(config, slug, path.resolve(c));
    }
    return path.resolve(c);
  }

  if (slug) {
    const roots = [...new Set([...(config.scanRoots || []), config.reposDir, config.clonesDir].filter(Boolean))].filter((d) => fs.existsSync(d));
    if (roots.length) {
      log(`Procurando o clone de ${slug} em ${roots.join(", ")}…`);
      const match = (await findClones(roots, { depth: 4 })).find((c) => c.ref.slug === slug);
      if (match) { rememberClone(config, slug, match.path); return match.path; }
    }
    const cloneUrl = info?.cloneUrl || (/^(https?|ssh|git):\/\/|@/.test(name || "") ? name : null);
    if (cloneUrl && config.autoClone !== false) {
      const ref = parseRemote(cloneUrl) || info;
      const dir = path.join(config.clonesDir || path.join(CONFIG_DIR, "repos"), ref.host, ...ref.owner.split("/"), ref.name);
      if (isClone(dir)) { rememberClone(config, slug, dir); return dir; }
      fs.mkdirSync(path.dirname(dir), { recursive: true });
      log(`Clone local não encontrado. git clone ${cloneUrl} ${dir}`);
      await git(path.dirname(dir), ["clone", cloneUrl, dir], { timeoutMs: 30 * 60_000 });
      rememberClone(config, slug, dir);
      return dir;
    }
  }
  const hint = slug || name || "<repositorio>";
  throw new Error(
    `Clone local do repositório "${hint === "<repositorio>" ? "(não informado)" : hint}" não encontrado. ` +
      `Rode 'sisflow-agent repos scan <pasta-dos-projetos>' ou 'sisflow-agent repos add ${hint} <caminho-do-clone>'.`,
  );
}

async function hasRemote(repo) {
  return (await git(repo, ["remote"])).split(/\s+/).includes("origin");
}

async function defaultBranch(repo) {
  try {
    return (await git(repo, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"])).replace(/^origin\//, "");
  } catch {
    return git(repo, ["rev-parse", "--abbrev-ref", "HEAD"]);
  }
}

/**
 * Creates (or recreates) an isolated worktree for the run's branch, starting from the up-to-date base branch.
 * With resume=true (retry continuing from a step) it keeps the previous attempt's worktree, or rebuilds it from the
 * pushed branch. Returns { repo, dir, baseBranch, remote, source } where source is "worktree", "remote" or "base".
 */
export async function prepareWorktree(config, run, log, { resume = false } = {}) {
  const repo = await resolveRepoPath(config, run, log);
  const remote = await hasRemote(repo);
  if (remote) {
    log(`git fetch origin (${repo})`);
    await git(repo, ["fetch", "origin", "--prune"], { timeoutMs: 5 * 60_000 });
  }
  const baseBranch = run.baseBranch || (await defaultBranch(repo));
  const startPoint = remote ? `origin/${baseBranch}` : baseBranch;
  const repoName = path.basename(repo);
  // Retries share the first attempt's workspace key, so they find the worktree it left behind.
  const key = String(run.workspaceKey || run.id).slice(0, 8);
  const dir = path.join(config.worktreesDir, repoName, `${run.itemKey.replace(/[^A-Za-z0-9]+/g, "-")}-${key}`);

  await git(repo, ["worktree", "prune"]);
  if (resume && fs.existsSync(path.join(dir, ".git"))) {
    const branch = await git(dir, ["rev-parse", "--abbrev-ref", "HEAD"]).catch(() => "");
    if (branch === run.branchName) {
      log(`Reaproveitando o worktree da tentativa anterior: ${dir}`);
      recordWorkspace(run.workspaceKey || run.id, { dir, repo, branch: run.branchName, baseBranch, remote, itemKey: run.itemKey, runId: run.id });
      return { repo, dir, baseBranch, remote, source: "worktree" };
    }
  }
  let source = "base";
  let from = startPoint;
  if (resume && remote && (await git(repo, ["rev-parse", "--verify", "--quiet", `refs/remotes/origin/${run.branchName}`]).catch(() => ""))) {
    from = `origin/${run.branchName}`;
    source = "remote";
  }

  if (fs.existsSync(dir)) {
    await git(repo, ["worktree", "remove", "--force", dir]).catch(() => fs.rmSync(dir, { recursive: true, force: true }));
  }
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  // If the branch is checked out in another worktree from a previous attempt, detach it first.
  const list = await git(repo, ["worktree", "list", "--porcelain"]);
  for (const block of list.split(/\n\n/)) {
    if (block.includes(`branch refs/heads/${run.branchName}`)) {
      const wt = block.match(/^worktree (.+)$/m)?.[1];
      if (wt && path.resolve(wt) !== path.resolve(repo)) await git(repo, ["worktree", "remove", "--force", wt]).catch(() => {});
    }
  }
  log(`git worktree add ${dir} -B ${run.branchName} ${from}`);
  await git(repo, ["worktree", "add", "-B", run.branchName, dir, from]);
  recordWorkspace(run.workspaceKey || run.id, { dir, repo, branch: run.branchName, baseBranch, remote, itemKey: run.itemKey, runId: run.id });
  return { repo, dir, baseBranch, remote, source };
}

/**
 * Workflows without worktree (useWorktree=false, test-only flows): an empty folder for the run, no repository nor branch.
 * Retries and follow-ups share the first attempt's folder, so what it left there (notes, test cases) is still around.
 */
export function prepareScratch(config, run, log, { resume = false } = {}) {
  const key = String(run.workspaceKey || run.id).slice(0, 8);
  const dir = path.join(config.worktreesDir, "_sem-branch", `${run.itemKey.replace(/[^A-Za-z0-9]+/g, "-")}-${key}`);
  const existed = fs.existsSync(dir);
  if (existed && !resume) fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  log(existed && resume ? `Reaproveitando a pasta de trabalho da tentativa anterior: ${dir}` : `Pasta de trabalho sem branch: ${dir}`);
  return { repo: null, dir, baseBranch: run.baseBranch || "", remote: false, source: existed && resume ? "worktree" : "base", scratch: true };
}

export async function removeWorktree(ws) {
  if (!ws) return;
  if (ws.scratch) { fs.rmSync(ws.dir, { recursive: true, force: true }); return; }
  await git(ws.repo, ["worktree", "remove", "--force", ws.dir]).catch(() => {});
}
