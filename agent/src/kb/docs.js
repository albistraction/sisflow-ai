import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";

/** Splits YAML frontmatter from a Markdown document. */
export function parseDoc(content) {
  const m = /^﻿?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(content);
  if (!m) return { meta: {}, body: content, hasFrontmatter: false };
  let meta = {};
  try { meta = parseYaml(m[1]) || {}; } catch (e) { return { meta: {}, body: content.slice(m[0].length), hasFrontmatter: true, error: e.message }; }
  return { meta: typeof meta === "object" ? meta : {}, body: content.slice(m[0].length), hasFrontmatter: true };
}

export function titleOf(doc, relPath) {
  if (doc.meta.title) return String(doc.meta.title);
  const h1 = /^#\s+(.+?)\s*#*\s*$/m.exec(doc.body);
  return h1 ? h1[1] : relPath;
}

export function summaryOf(doc) {
  for (const block of doc.body.split(/\r?\n\s*\r?\n/)) {
    const b = block.trim();
    if (!b || /^(#|<|\||```|- |\* |>)/.test(b)) continue;
    const plain = b.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();
    if (plain.length >= 3) return plain.length > 160 ? `${plain.slice(0, 159)}…` : plain;
  }
  return "";
}

const headings = (body) => [...body.matchAll(/^(#{1,6})\s+(.+?)\s*$/gm)].map((m) => m[2].replace(/<!--.*?-->/g, "").trim().toLowerCase());

/**
 * Checks documents against the template: known type, required frontmatter, required sections, broken relative
 * links. Generated folders (kb:gen) and the index are checked too. Returns [{ path, problem }].
 */
export function checkDocs(files, template) {
  const types = new Map((template.docTypes || []).map((t) => [t.type, t]));
  const known = new Set(files.map((f) => f.path));
  const problems = [];
  for (const f of files) {
    const content = fs.readFileSync(f.abs, "utf8");
    const doc = parseDoc(content);
    const add = (problem) => problems.push({ path: f.path, problem });
    if (doc.error) add(`frontmatter inválido: ${doc.error}`);
    const isInternal = /(^|\/)(INDEX|_inventario)\.md$/i.test(f.path);
    const t = types.get(doc.meta.type);
    if (!isInternal && !doc.meta.type && f.path !== "README.md" && f.path !== "glossary.md") add("sem frontmatter type (tipos do modelo: " + [...types.keys()].join(", ") + ")");
    else if (t) {
      for (const [field, spec] of Object.entries(t.frontmatter || {})) {
        if (spec.required && (doc.meta[field] === undefined || doc.meta[field] === null || doc.meta[field] === "")) add(`frontmatter: falta "${field}"`);
        if (spec.type === "enum" && doc.meta[field] !== undefined && spec.values && !spec.values.includes(String(doc.meta[field]))) add(`frontmatter: "${field}" deve ser ${spec.values.join(" | ")}`);
      }
      const hs = headings(doc.body);
      for (const s of t.sections || []) if (s.required && !hs.includes(String(s.heading).toLowerCase())) add(`falta a seção "${s.heading}"`);
    }
    for (const m of doc.body.matchAll(/\]\(([^)\s#]+\.md)(#[^)]*)?\)/g)) {
      const target = m[1];
      if (/^[a-z]+:/i.test(target)) continue;
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(f.path), target));
      if (!known.has(resolved)) add(`link quebrado: ${target}`);
    }
  }
  return problems;
}

/** INDEX.md: every document grouped by type, with its one-line summary. What an agent reads first. */
export function buildIndex(files, template) {
  const names = new Map((template.docTypes || []).map((t) => [t.type, t.name]));
  const groups = new Map();
  for (const f of files) {
    if (/(^|\/)INDEX\.md$/i.test(f.path)) continue;
    const doc = parseDoc(fs.readFileSync(f.abs, "utf8"));
    const type = doc.meta.type || (f.path === "README.md" ? "overview" : f.path === "glossary.md" ? "glossary" : "outros");
    if (!groups.has(type)) groups.set(type, []);
    groups.get(type).push(`- [${titleOf(doc, f.path).replace(/[[\]]/g, "")}](${f.path})${summaryOf(doc) ? ` — ${summaryOf(doc)}` : ""}`);
  }
  const order = [...(template.docTypes || []).map((t) => t.type), "database", "db-module", "outros"];
  const lines = ["---", "type: index", "---", "# Índice da documentação", "", "Gerado por `sisflow-agent kb index`. Comece por aqui: cada linha é um documento e o que ele responde.", ""];
  for (const type of [...new Set([...order, ...groups.keys()])]) {
    if (!groups.has(type)) continue;
    lines.push(`## ${names.get(type) || type}`, "", ...groups.get(type), "");
  }
  return lines.join("\n");
}
