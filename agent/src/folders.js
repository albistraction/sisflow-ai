import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

/** Special folders a workflow step (FOLDER_ACCESS) may open to Claude, with the label shown in the logs. */
export const SPECIAL_FOLDERS = {
  DOCUMENTS: "Documentos",
  DOWNLOADS: "Downloads",
  DESKTOP: "Área de trabalho",
  PICTURES: "Imagens",
  VIDEOS: "Vídeos",
  MUSIC: "Músicas",
  HOME: "Pasta do usuário",
  REPO: "Repositório mapeado",
};

// Windows keeps where each folder really is (OneDrive, another drive, a translated name) under User Shell Folders.
const WINDOWS_VALUE = {
  DOCUMENTS: "Personal", DOWNLOADS: "{374DE290-123F-4565-9164-39C4925E467B}", DESKTOP: "Desktop",
  PICTURES: "My Pictures", VIDEOS: "My Video", MUSIC: "My Music",
};
const XDG_NAME = { DOCUMENTS: "DOCUMENTS", DOWNLOADS: "DOWNLOAD", DESKTOP: "DESKTOP", PICTURES: "PICTURES", VIDEOS: "VIDEOS", MUSIC: "MUSIC" };
const DEFAULT_NAME = { DOCUMENTS: "Documents", DOWNLOADS: "Downloads", DESKTOP: "Desktop", PICTURES: "Pictures", VIDEOS: "Videos", MUSIC: "Music" };

function windowsShellFolder(folder) {
  try {
    const out = execFileSync("reg", ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders", "/v", WINDOWS_VALUE[folder]],
      { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
    const m = out.match(/REG_(?:EXPAND_)?SZ\s+(.+)$/m);
    return m ? m[1].trim().replace(/%([^%]+)%/g, (all, v) => process.env[v] ?? all) : null;
  } catch { return null; }
}

function xdgFolder(folder) {
  try {
    const out = execFileSync("xdg-user-dir", [XDG_NAME[folder]], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return out && out !== os.homedir() ? out : null;
  } catch { return null; }
}

/** Where a special folder is for the user running this process. */
export function specialFolderPath(folder, { platform = process.platform, home = os.homedir(), lookup } = {}) {
  if (!SPECIAL_FOLDERS[folder]) throw new Error(`Pasta especial desconhecida: ${folder}`);
  if (folder === "HOME") return home;
  const found = lookup ? lookup(folder) : platform === "win32" ? windowsShellFolder(folder) : platform === "linux" ? xdgFolder(folder) : null;
  if (found) return found;
  return path.join(home, platform === "darwin" && folder === "VIDEOS" ? "Movies" : DEFAULT_NAME[folder]);
}

/**
 * The folder a FOLDER_ACCESS step opens: the special folder plus the optional subfolder, which must stay inside it.
 * The folder has to exist: the step never creates folders in the user's home.
 */
export function resolveFolderAccess(step, options = {}) {
  if (step.folder === "REPO") return resolveRepoFolder(step.subfolder, options.repos || {});
  const base = path.resolve(specialFolderPath(step.folder, options));
  const sub = String(step.subfolder || "").trim();
  if (sub && (path.isAbsolute(sub) || /^[A-Za-z]:/.test(sub) || sub.split(/[/\\]+/).some((p) => p === "." || p === ".."))) {
    throw new Error(`Subpasta inválida: "${sub}". Use um caminho dentro de ${SPECIAL_FOLDERS[step.folder]}, sem ".." nem caminho absoluto.`);
  }
  const target = path.resolve(base, sub);
  const rel = path.relative(base, target);
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error(`A subpasta "${sub}" sai de ${SPECIAL_FOLDERS[step.folder]}.`);
  let stat;
  try { stat = fs.statSync(target); } catch { stat = null; }
  if (!stat?.isDirectory()) throw new Error(`A pasta ${target} não existe nesta máquina. Crie a pasta ou ajuste a subpasta no workflow.`);
  return target;
}

/**
 * FOLDER_ACCESS with folder REPO: another repository this runner already maps (repos scan / repos add), by slug
 * (github.com/acme/gerador), by owner/name or by name. Lets an agent read, say, the project that generates a schema.
 */
export function resolveRepoFolder(ref, repos = {}) {
  const wanted = String(ref || "").trim().toLowerCase().replace(/\.git$/, "").replace(/\/+$/, "");
  if (!wanted) throw new Error("Informe o repositório (slug, dono/nome ou nome) na subpasta do passo.");
  const entries = Object.entries(repos);
  const match = entries.find(([slug]) => slug.toLowerCase() === wanted)
    || entries.find(([slug]) => slug.toLowerCase().endsWith(`/${wanted}`));
  if (!match) throw new Error(`O repositório "${ref}" não está mapeado neste runner. Rode: sisflow-agent repos add <repositorio> <pasta-do-clone>`);
  const dir = path.resolve(match[1]);
  let stat;
  try { stat = fs.statSync(dir); } catch { stat = null; }
  if (!stat?.isDirectory()) throw new Error(`A pasta do repositório ${match[0]} (${dir}) não existe nesta máquina.`);
  return dir;
}
