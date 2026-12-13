import fs from "node:fs";
import path from "node:path";

const SKIP_DIRS = new Set([".git", "node_modules", ".svn", ".hg", "target", "bin", "obj", "dist", "build", ".idea", ".vs"]);

/** Glob → RegExp over forward-slash paths. Supports **, *, ? and {a,b}. */
export function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        const slash = glob[i + 2] === "/";
        re += slash ? "(?:.*/)?" : ".*";
        i += slash ? 2 : 1;
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else if (c === "{") {
      const close = glob.indexOf("}", i);
      if (close === -1) { re += "\\{"; continue; }
      re += `(?:${glob.slice(i + 1, close).split(",").map((p) => p.replace(/[.+^$()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*")).join("|")})`;
      i = close;
    } else re += /[.+^$()|[\]\\]/.test(c) ? `\\${c}` : c;
  }
  return new RegExp(`^${re}$`, process.platform === "win32" ? "i" : "");
}

const hasWildcard = (p) => /[*?{]/.test(p);

function* walk(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) yield* walk(full); } else if (e.isFile()) yield full;
  }
}

/** Throws unless `file` (symlinks resolved) is inside `root`. */
export function assertInside(root, file) {
  const real = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
  const rel = path.relative(real(root), real(file));
  if (rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))) return;
  throw new Error(`Fora da pasta permitida: ${file}`);
}

/**
 * Resolves files from paths, folders and globs, relative to cwd. A folder means every file under it.
 * Returns absolute paths, sorted, without duplicates. Throws when a pattern matches nothing, so a typo
 * is not silently profiled as "empty". With `root`, every file must be inside it.
 */
export function expandInputs(patterns, cwd = process.cwd(), { root } = {}) {
  const out = new Set();
  for (const raw of patterns) {
    const pattern = raw.replace(/\\/g, "/");
    const before = out.size;
    if (!hasWildcard(pattern)) {
      const abs = path.resolve(cwd, pattern);
      if (!fs.existsSync(abs)) throw new Error(`Não encontrado: ${raw}`);
      if (fs.statSync(abs).isDirectory()) for (const f of walk(abs)) out.add(f);
      else out.add(abs);
    } else {
      const parts = pattern.split("/");
      const firstWild = parts.findIndex(hasWildcard);
      const base = path.resolve(cwd, parts.slice(0, firstWild).join("/") || ".");
      const re = globToRegExp(parts.slice(firstWild).join("/"));
      for (const f of walk(base)) if (re.test(path.relative(base, f).split(path.sep).join("/"))) out.add(f);
    }
    if (out.size === before) throw new Error(`Nenhum arquivo para: ${raw}`);
  }
  if (root) for (const f of out) assertInside(root, f);
  return [...out].sort();
}
