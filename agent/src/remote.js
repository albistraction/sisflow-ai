import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { git, run as runProc, setGitCredential } from "./proc.js";

/**
 * Remote workspace: lets the app browse, diff, edit and commit a run's worktree on this machine, and reports this
 * machine (RustDesk ID) so the app can open a remote session. Nothing here runs unless the app asks.
 */

const home = () => process.env.SISFLOW_HOME || path.join(os.homedir(), ".sisflow");
const registryFile = () => path.join(home(), "workspaces.json");
const MAX_PATCH = 2_500_000;
const MAX_FILE = 1_000_000;
const MAX_ENTRIES = 2000;

/** Workspace keys of runs executing right now: the app cannot write into them. */
export const activeWorkspaces = new Set();

function readRegistry() {
  try { return JSON.parse(fs.readFileSync(registryFile(), "utf8")); } catch { return {}; }
}

/** workspaceKey → { dir, repo, branch, baseBranch, remote, itemKey, runId }. Written whenever a worktree is prepared. */
export function recordWorkspace(key, info) {
  if (!key) return;
  const all = readRegistry();
  all[key] = { ...all[key], ...info, updatedAt: new Date().toISOString() };
  // Keep the file small: the 300 most recent workspaces.
  const entries = Object.entries(all).sort((a, b) => String(b[1].updatedAt).localeCompare(String(a[1].updatedAt))).slice(0, 300);
  fs.mkdirSync(home(), { recursive: true });
  fs.writeFileSync(registryFile(), JSON.stringify(Object.fromEntries(entries), null, 2));
}

export function findWorkspace(key) { return key ? readRegistry()[key] || null : null; }

/** Worktrees created before the registry existed: <worktreesDir>/<repo>/<card>-<first 8 of key>. */
async function discoverWorkspace(key, payload, worktreesDir) {
  const root = worktreesDir || path.join(home(), "worktrees");
  if (!key || !fs.existsSync(root)) return null;
  const suffix = `-${String(key).slice(0, 8)}`;
  for (const repoDir of fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const d of fs.readdirSync(path.join(root, repoDir.name), { withFileTypes: true })) {
      if (!d.isDirectory() || !d.name.endsWith(suffix)) continue;
      const dir = path.join(root, repoDir.name, d.name);
      const common = await git(dir, ["rev-parse", "--path-format=absolute", "--git-common-dir"]).catch(() => "");
      if (!common) continue;
      const ws = { dir, repo: path.dirname(common), branch: payload.branch, baseBranch: payload.baseBranch, remote: true, itemKey: payload.itemKey, runId: payload.runId };
      recordWorkspace(key, ws);
      return ws;
    }
  }
  return null;
}

/** No worktree left (successful run): the mapped clone still has the run's branch. */
function cloneWorkspace(key, payload, config) {
  const repos = config.repos || {};
  const repo = (payload.repositorySlug && repos[payload.repositorySlug]) || (payload.repository && repos[payload.repository]);
  if (!repo || !fs.existsSync(path.join(repo, ".git")) || !payload.branch) return null;
  const root = config.worktreesDir || path.join(home(), "worktrees");
  const dir = path.join(root, path.basename(repo), `${String(payload.itemKey || "run").replace(/[^A-Za-z0-9]+/g, "-")}-${String(key).slice(0, 8)}`);
  return { dir, repo, branch: payload.branch, baseBranch: payload.baseBranch, remote: true, itemKey: payload.itemKey, runId: payload.runId };
}

const hasWorktree = (ws) => ws?.dir && fs.existsSync(path.join(ws.dir, ".git"));

async function baseRef(cwd, baseBranch) {
  for (const ref of [`origin/${baseBranch}`, baseBranch]) {
    if (!baseBranch) break;
    if (await git(cwd, ["rev-parse", "--verify", "--quiet", ref]).catch(() => "")) return ref;
  }
  return null;
}

function parseNameStatus(out) {
  return out.split(/\r?\n/).filter(Boolean).map((l) => { const [status, ...p] = l.split("\t"); return { status: status[0], path: p[p.length - 1] }; });
}

function mergeNumstat(files, out) {
  const byPath = new Map(files.map((f) => [f.path, f]));
  for (const l of out.split(/\r?\n/).filter(Boolean)) {
    const [a, d, ...p] = l.split("\t");
    const f = byPath.get(p.join("\t"));
    if (!f) continue;
    if (a === "-") f.binary = true; else { f.additions = Number(a); f.deletions = Number(d); }
  }
  return files;
}

/**
 * Diff of the work against the base branch: committed + uncommitted changes in a worktree (untracked files included),
 * or base...branch in the clone when the worktree no longer exists.
 */
export async function snapshotDiff(ws) {
  let cwd, range, live;
  if (hasWorktree(ws)) {
    cwd = ws.dir;
    const base = await baseRef(cwd, ws.baseBranch);
    if (!base) throw new Error(`Branch base ${ws.baseBranch} não encontrada`);
    await git(cwd, ["add", "-A", "-N"]).catch(() => {}); // untracked files show up in the diff (intent-to-add)
    range = [(await git(cwd, ["merge-base", base, "HEAD"])).trim()];
    live = true;
  } else if (ws?.repo && ws.branch && fs.existsSync(ws.repo)) {
    cwd = ws.repo;
    const base = await baseRef(cwd, ws.baseBranch);
    if (!base) throw new Error(`Branch base ${ws.baseBranch} não encontrada`);
    range = [`${base}...${ws.branch}`];
    live = false;
  } else {
    throw new Error("O worktree e o clone deste run não existem mais nesta máquina.");
  }
  const files = mergeNumstat(parseNameStatus(await git(cwd, ["diff", "--name-status", "--no-renames", ...range])),
    await git(cwd, ["diff", "--numstat", "--no-renames", ...range]));
  let patch = await git(cwd, ["diff", "--no-renames", "--no-color", ...range], { timeoutMs: 120_000 });
  const truncated = patch.length > MAX_PATCH;
  if (truncated) patch = patch.slice(0, MAX_PATCH);
  const head = await git(cwd, ["rev-parse", live ? "HEAD" : ws.branch]).catch(() => "");
  const uncommitted = live ? (await git(cwd, ["status", "--porcelain"]).catch(() => "")).split(/\r?\n/).filter(Boolean).length : 0;
  return { base: ws.baseBranch, branch: ws.branch, head, live, uncommitted, files, patch, truncated };
}

/** Sends the current diff to the app (shown in "Alterações" even after this machine goes offline). Never throws. */
export async function uploadDiff(api, runId, ws) {
  try {
    const diff = await snapshotDiff(ws);
    await api.diff(runId, diff);
  } catch { /* best effort */ }
}

function safeJoin(root, rel) {
  const target = path.resolve(root, rel || ".");
  const rootReal = fs.realpathSync(root);
  const real = fs.existsSync(target) ? fs.realpathSync(target) : path.resolve(rootReal, rel || ".");
  if (real !== rootReal && !real.startsWith(rootReal + path.sep)) throw new Error("Caminho fora do workspace");
  if (rel && rel.split(/[\\/]/).includes(".git")) throw new Error("A pasta .git não é acessível pelo app");
  return target;
}

async function statusMap(dir) {
  // Not git(): it trims the output, and porcelain lines start with a meaningful space (" M file").
  const res = await runProc("git", ["status", "--porcelain=v1", "-uall"], { cwd: dir }).catch(() => ({ stdout: "" }));
  const map = new Map();
  for (const l of res.stdout.split(/\r?\n/).filter(Boolean)) {
    const xy = l.slice(0, 2);
    const status = xy === "??" || xy.includes("A") ? "A" : xy.includes("D") ? "D" : "M";
    map.set(l.slice(3).replace(/^"|"$/g, ""), status);
  }
  return map;
}

async function tree(ws, rel) {
  if (hasWorktree(ws)) {
    const dir = safeJoin(ws.dir, rel);
    const status = await statusMap(ws.dir);
    const prefix = rel ? `${rel.replace(/\/+$/, "")}/` : "";
    const entries = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.name !== ".git").slice(0, MAX_ENTRIES).map((e) => {
      const p = prefix + e.name;
      const isDir = e.isDirectory();
      const changed = isDir ? [...status.keys()].some((k) => k.startsWith(`${p}/`)) : status.has(p);
      let size = null;
      if (!isDir) try { size = fs.statSync(path.join(dir, e.name)).size; } catch { /* broken link */ }
      return { name: e.name, path: p, type: isDir ? "dir" : "file", size, status: isDir ? (changed ? "M" : null) : status.get(p) || null };
    });
    return { live: true, path: rel || "", entries: sortEntries(entries) };
  }
  if (!ws?.repo || !ws.branch) throw new Error("O worktree deste run não existe mais nesta máquina.");
  const spec = rel ? `${ws.branch}:${rel}` : `${ws.branch}:`;
  const out = await git(ws.repo, ["ls-tree", "-l", spec]);
  const prefix = rel ? `${rel.replace(/\/+$/, "")}/` : "";
  const entries = out.split(/\r?\n/).filter(Boolean).slice(0, MAX_ENTRIES).map((l) => {
    const [meta, name] = l.split("\t");
    const [, type, , size] = meta.split(/\s+/);
    return { name, path: prefix + name, type: type === "tree" ? "dir" : "file", size: size === "-" ? null : Number(size), status: null };
  });
  return { live: false, path: rel || "", entries: sortEntries(entries) };
}

const sortEntries = (e) => e.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1));

const looksBinary = (buf) => buf.subarray(0, 8000).includes(0);

async function readFile(ws, rel) {
  if (!rel) throw new Error("Informe o arquivo");
  if (hasWorktree(ws)) {
    const file = safeJoin(ws.dir, rel);
    const size = fs.statSync(file).size;
    if (size > MAX_FILE) return { path: rel, size, tooLarge: true };
    const buf = fs.readFileSync(file);
    if (looksBinary(buf)) return { path: rel, size, binary: true };
    return { path: rel, size, content: buf.toString("utf8"), live: true };
  }
  if (!ws?.repo || !ws.branch) throw new Error("O worktree deste run não existe mais nesta máquina.");
  const size = Number(await git(ws.repo, ["cat-file", "-s", `${ws.branch}:${rel}`]));
  if (size > MAX_FILE) return { path: rel, size, tooLarge: true };
  const res = await runProc("git", ["show", `${ws.branch}:${rel}`], { cwd: ws.repo });
  if (res.code !== 0) throw new Error(res.stderr.trim().slice(0, 500));
  if (res.stdout.includes("\u0000")) return { path: rel, size, binary: true };
  return { path: rel, size, content: res.stdout, live: false };
}

/** Writes need a worktree: recreate it from the run's branch when a successful run already removed it. */
async function ensureWorktree(ws, key) {
  if (hasWorktree(ws)) return ws;
  if (!ws?.repo || !ws.branch || !ws.dir) throw new Error("O worktree deste run não existe mais nesta máquina.");
  await git(ws.repo, ["worktree", "prune"]);
  fs.mkdirSync(path.dirname(ws.dir), { recursive: true });
  await git(ws.repo, ["worktree", "add", ws.dir, ws.branch]);
  recordWorkspace(key, ws);
  return ws;
}

/** Handles WS_* commands from the app. Returns the result object (or throws). */
/** Diff uploads still running, by worktree. */
const backgroundDiffs = new Map();

export async function handleWorkspaceCommand(api, cmd, log = console.log, config = {}) {
  const p = cmd.payload || {};
  const key = p.workspaceKey;
  const ws = findWorkspace(key) || await discoverWorkspace(key, p, config.worktreesDir) || cloneWorkspace(key, p, config);
  if (!ws) throw new Error(`Esta máquina não tem o workspace do ${p.itemKey || "run"} (ele rodou em outro runner ou foi limpo).`);
  // The diff upload after a save runs in the background and touches the git index: let it finish before
  // the next command, or a quick save-then-commit fails on index.lock.
  await backgroundDiffs.get(ws.dir);
  switch (cmd.type) {
    case "WS_TREE": return tree(ws, p.path || "");
    case "WS_FILE": return readFile(ws, p.path);
    case "WS_DIFF": return snapshotDiff(ws);
    case "WS_WRITE": {
      if (activeWorkspaces.has(key)) throw new Error("Há um run trabalhando neste workspace agora; espere ele terminar.");
      await ensureWorktree(ws, key);
      const file = safeJoin(ws.dir, p.path);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, p.content ?? "", "utf8");
      log(`✎ ${p.itemKey}: ${p.path} salvo pelo app`);
      const upload = uploadDiff(api, p.runId, ws).finally(() => { if (backgroundDiffs.get(ws.dir) === upload) backgroundDiffs.delete(ws.dir); });
      backgroundDiffs.set(ws.dir, upload);
      return { path: p.path, size: Buffer.byteLength(p.content ?? "") };
    }
    case "WS_COMMIT": {
      if (activeWorkspaces.has(key)) throw new Error("Há um run trabalhando neste workspace agora; espere ele terminar.");
      await ensureWorktree(ws, key);
      if (cmd.gitCredential?.token) setGitCredential(cmd.gitCredential.host, cmd.gitCredential.token);
      await git(ws.dir, ["add", "-A"]);
      const pending = await git(ws.dir, ["status", "--porcelain"]);
      let committed = false;
      if (pending) {
        await git(ws.dir, ["commit", "-F", "-"], { input: p.message || "Ajustes pelo SisFlow" });
        committed = true;
      }
      let pushed = false;
      if (p.push !== false && ws.remote !== false) {
        await git(ws.dir, ["push", "-u", "origin", `HEAD:refs/heads/${ws.branch}`], { timeoutMs: 5 * 60_000 });
        pushed = true;
      }
      const sha = await git(ws.dir, ["rev-parse", "--short", "HEAD"]);
      log(`⇡ ${p.itemKey}: commit ${committed ? sha : "(nada novo)"}${pushed ? " enviado" : ""} pelo app`);
      await uploadDiff(api, p.runId, ws);
      return { committed, pushed, sha };
    }
    default:
      throw new Error(`Pedido desconhecido: ${cmd.type}`);
  }
}

// ── RustDesk ───────────────────────────────────────────────────────────────

export function rustdeskCandidates(config = {}) {
  const list = [];
  if (config.rustdeskPath) list.push(config.rustdeskPath);
  if (process.platform === "win32") {
    for (const base of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs")])
      if (base) list.push(path.join(base, "RustDesk", "rustdesk.exe"));
  } else if (process.platform === "darwin") {
    list.push("/Applications/RustDesk.app/Contents/MacOS/RustDesk");
  } else {
    list.push("/usr/bin/rustdesk", "/usr/local/bin/rustdesk");
  }
  return list.filter((p) => fs.existsSync(p));
}

/** The RustDesk ID of this machine: config.rustdeskId, else `rustdesk --get-id`. */
export async function rustdeskId(config = {}) {
  if (config.rustdeskId) return String(config.rustdeskId).replace(/\s+/g, "");
  for (const exe of rustdeskCandidates(config)) {
    try {
      const res = await runProc(exe, ["--get-id"], { timeoutMs: 15_000 });
      const id = `${res.stdout}\n${res.stderr}`.match(/\b\d{6,12}\b/)?.[0];
      if (id) return id;
    } catch { /* not runnable */ }
  }
  return null;
}

/** Reports this machine to the app on start and every minute (online status, RustDesk ID, gh hosts). */
export async function helloLoop(api, config, { isStopping, ghHosts = async () => [], version = "", log = console.log } = {}) {
  let id = await rustdeskId(config);
  if (id) log(`RustDesk ID desta máquina: ${id} (acesso remoto pelo app)`);
  let lastId = Date.now();
  let failed = false;
  while (!isStopping()) {
    if (Date.now() - lastId > 10 * 60_000) { id = await rustdeskId(config); lastId = Date.now(); }
    try {
      const res = await api.hello({ name: config.runnerName, hostname: os.hostname(), os: `${os.type()} ${os.release()}`.slice(0, 100), version,
        rustdeskId: id || undefined, ghHosts: await ghHosts().catch(() => []) });
      // Runs at the same time, set for this machine in the app (Máquinas).
      if (Number.isInteger(res?.maxRuns) && res.maxRuns > 0) {
        if (config.serverMaxRuns && config.serverMaxRuns !== res.maxRuns) log(`Limite desta máquina mudou no app: ${res.maxRuns} run(s) ao mesmo tempo.`);
        config.serverMaxRuns = res.maxRuns;
      }
      if (failed) { log("✔ Máquina registrada no app (Máquinas)."); failed = false; }
    } catch (e) {
      if (e.status === 404) return; // server without the runner registry
      if (!failed) log(`Não consegui registrar esta máquina no app (Máquinas): ${e.message}`);
      failed = true;
    }
    for (let i = 0; i < 60 && !isStopping(); i++) await new Promise((r) => setTimeout(r, 1000));
  }
}
