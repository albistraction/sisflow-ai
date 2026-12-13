import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { git } from "../proc.js";
import { parseRemote } from "../repo-ref.js";

export const KB_CONFIG = ".sisflow/kb.yml";
export const DEFAULT_ROOT = "docs/kb";
export const DEFAULT_TEMPLATE = "sisflow/padrao@1";

/** The repository's KB settings (.sisflow/kb.yml), or the defaults. */
export function readKbConfig(repoDir) {
  const file = path.join(repoDir, KB_CONFIG);
  let cfg = {};
  if (fs.existsSync(file)) {
    try { cfg = parseYaml(fs.readFileSync(file, "utf8")) || {}; } catch (e) { throw new Error(`${KB_CONFIG} inválido: ${e.message}`); }
  }
  const root = String(cfg.root || DEFAULT_ROOT).replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!root || root.split("/").includes("..")) throw new Error(`${KB_CONFIG}: root inválido (${cfg.root})`);
  return { ...cfg, root, template: cfg.template || DEFAULT_TEMPLATE };
}

/**
 * Where the KB of the repository containing `dir` lives and which SisFlow project it belongs to:
 * { repoDir, root, kbDir, slug, commit, config, projectId? }. projectId comes from kb.yml or, with an api, from the
 * repository's slug (the repository must be linked to a project in SisFlow: sisflow-agent repos scan).
 */
export async function kbContext(dir = process.cwd(), api) {
  const repoDir = await git(dir, ["rev-parse", "--show-toplevel"], { timeoutMs: 15_000 }).catch(() => null);
  if (!repoDir) throw new Error(`${dir} não está dentro de um repositório git.`);
  const config = readKbConfig(repoDir);
  let slug = null;
  try { slug = parseRemote(await git(repoDir, ["remote", "get-url", "origin"], { timeoutMs: 15_000 }))?.slug || null; } catch { /* no origin */ }
  const commit = await git(repoDir, ["rev-parse", "HEAD"], { timeoutMs: 15_000 }).catch(() => null);
  const ctx = { repoDir: path.resolve(repoDir), root: config.root, kbDir: path.resolve(repoDir, config.root), slug, commit, config, projectId: config.projectId || null };
  if (!ctx.projectId && api) {
    if (!slug) throw new Error("O repositório não tem remote origin reconhecido; informe projectId em .sisflow/kb.yml.");
    try {
      ctx.projectId = (await api.kbResolve(slug)).projectId;
    } catch (e) {
      if (e.status === 404) throw new Error(`O repositório ${slug} não está ligado a um projeto no SisFlow. Rode: sisflow-agent repos scan ${repoDir}`);
      throw e;
    }
  }
  return ctx;
}

/** Every Markdown file under the KB folder, as { path (relative, forward slashes), abs }. */
export function kbFiles(kbDir) {
  const out = [];
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walk(abs);
      else if (e.isFile() && e.name.toLowerCase().endsWith(".md")) out.push({ path: path.relative(kbDir, abs).split(path.sep).join("/"), abs });
    }
  };
  walk(kbDir);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
