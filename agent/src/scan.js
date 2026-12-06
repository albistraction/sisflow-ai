import fs from "node:fs";
import path from "node:path";
import { git } from "./proc.js";
import { parseRemote } from "./repo-ref.js";

const SKIP = new Set(["node_modules", ".git", "dist", "build", "target", "bin", "obj", ".venv", "venv", "vendor", ".next", ".cache"]);

/** Finds git clones under the given folders (the folder itself counts), up to `depth` levels deep. */
export async function findClones(dirs, { depth = 3 } = {}) {
  const found = [];
  const seen = new Set();
  async function visit(dir, level) {
    let real;
    try { real = fs.realpathSync(dir); } catch { return; }
    if (seen.has(real)) return;
    seen.add(real);
    if (fs.existsSync(path.join(dir, ".git"))) {
      const info = await describe(dir);
      if (info) found.push(info);
      return; // do not descend into a clone (submodules/nested repos are not separate projects)
    }
    if (level >= depth) return;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (!e.isDirectory() || SKIP.has(e.name) || e.name.startsWith(".")) continue;
      await visit(path.join(dir, e.name), level + 1);
    }
  }
  for (const d of dirs) await visit(path.resolve(d), 0);
  return found;
}

/** { path, remoteUrl, defaultBranch, ref } of a clone with an origin remote, or null. */
export async function describe(dir) {
  let remoteUrl;
  try { remoteUrl = await git(dir, ["remote", "get-url", "origin"], { timeoutMs: 15_000 }); } catch { return null; }
  const ref = parseRemote(remoteUrl);
  if (!ref) return null;
  let defaultBranch = "";
  try {
    defaultBranch = (await git(dir, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], { timeoutMs: 15_000 })).replace(/^origin\//, "");
  } catch { /* origin/HEAD unknown: the server keeps its default */ }
  return { path: path.resolve(dir), remoteUrl, defaultBranch, ref };
}
