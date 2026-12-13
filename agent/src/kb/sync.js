import fs from "node:fs";
import path from "node:path";
import { kbFiles } from "./project.js";

/** Sends every KB file of the repository to SisFlow (a mirror: files missing from Git are removed there). */
export async function syncPush(api, ctx, { full = true } = {}) {
  const files = kbFiles(ctx.kbDir).map((f) => ({ path: f.path, content: fs.readFileSync(f.abs, "utf8") }));
  return api.kbSync(ctx.projectId, { commit: ctx.commit || undefined, files, full });
}

/**
 * Publishes the KB folder of this working copy straight to SisFlow, without Git: each changed document is saved as
 * an edit made in the app (pending export), so a later mirror of the main branch never removes it, and kb pull can
 * still bring it to the repository one day. Unchanged documents are skipped; a document someone changed meanwhile
 * is reported, not overwritten.
 */
export async function publishToApp(api, ctx) {
  const result = { created: [], updated: [], unchanged: 0, conflicts: [] };
  for (const f of kbFiles(ctx.kbDir)) {
    const content = fs.readFileSync(f.abs, "utf8");
    let current = null;
    try { current = await api.kbDocument(ctx.projectId, f.path); } catch (e) { if (e.status !== 404) throw e; }
    if (current && current.content === content) { result.unchanged++; continue; }
    try {
      await api.kbWrite(ctx.projectId, { path: f.path, content, baseVersion: current ? current.version : undefined });
      (current ? result.updated : result.created).push(f.path);
    } catch (e) {
      if (e.status === 409) result.conflicts.push(f.path); else throw e;
    }
  }
  return result;
}

/**
 * Writes into the repository the documents edited in SisFlow (or generated from a schema) that Git does not have
 * yet. With ack, tells SisFlow they are exported — use it only when the files go straight to the main branch;
 * through a pull request, the next sync of main clears them by itself.
 */
export async function syncPull(api, ctx, { ack = false } = {}) {
  const pending = await api.kbPending(ctx.projectId);
  const written = [], removed = [];
  for (const p of pending) {
    const target = path.resolve(ctx.kbDir, p.path);
    const rel = path.relative(ctx.kbDir, target);
    if (rel.startsWith("..") || path.isAbsolute(rel)) continue; // never write outside the KB folder
    if (p.deleted) {
      if (fs.existsSync(target)) { fs.rmSync(target); removed.push(p.path); }
    } else {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, p.content);
      written.push(p.path);
    }
  }
  if (ack && pending.length) await api.kbAck(ctx.projectId, pending.map((p) => ({ path: p.path, version: p.version })));
  return { written, removed, total: pending.length };
}
