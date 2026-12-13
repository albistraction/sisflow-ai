import fs from "node:fs";
import path from "node:path";
import { parseAllDocuments } from "yaml";
import { readXml } from "./xml-stream.js";
import { expandInputs } from "./files.js";

/**
 * Structural profile of files in an unknown format (XML, JSON, YAML): one merged tree of every element/key
 * with counts, presence, value kinds and samples, plus hints of fields that look like references to keys.
 * It is what lets an AI learn a proprietary format (a 1M-line schema XML, say) from a few hundred lines,
 * without reading the files. Values are only sampled: nothing here is meant to leave the machine whole.
 */

export const DEFAULTS = { samples: 5, enumMax: 12, distinctCap: 2000, valueMax: 80, maxDepth: 40 };

const XML_EXT = /\.(xml|xsd|xmi|xsl|xslt|wsdl|dbml|edmx|hbm|config|csproj|resx|plist|svg)$/i;
const JSON_EXT = /\.(json|jsonc|json5)$/i;
const YAML_EXT = /\.(ya?ml)$/i;

export function detectFormat(file) {
  if (XML_EXT.test(file)) return "xml";
  if (JSON_EXT.test(file)) return "json";
  if (YAML_EXT.test(file)) return "yaml";
  const fd = fs.openSync(file, "r");
  try {
    const head = Buffer.alloc(256);
    const n = fs.readSync(fd, head, 0, 256, 0);
    const s = head.subarray(0, n).toString("latin1").replace(/^﻿|^\xEF\xBB\xBF/, "").trimStart();
    if (s.startsWith("<")) return "xml";
    if (s.startsWith("{") || s.startsWith("[")) return "json";
    return "yaml";
  } finally { fs.closeSync(fd); }
}

// ── value kinds ────────────────────────────────────────────────────────────────────────────────
export function kindOf(v) {
  if (v === null || v === undefined) return "null";
  if (typeof v === "boolean") return "bool";
  if (typeof v === "number") return Number.isInteger(v) ? "int" : "decimal";
  const s = String(v).trim();
  if (s === "") return "empty";
  if (/^[-+]?\d+$/.test(s)) return "int";
  if (/^[-+]?\d*[.,]\d+$/.test(s)) return "decimal";
  if (/^(true|false|yes|no|sim|n[aã]o)$/i.test(s)) return "bool";
  if (s.length === 1) return "char"; // S/N flags and one-letter codes look alike: describeField tells them apart
  if (/^\d{4}-\d{2}-\d{2}([T ][\d:.]+Z?)?$|^\d{2}\/\d{2}\/\d{4}/.test(s)) return "date";
  if (/^[A-Za-z_$][\w$.:-]*$/.test(s)) return "id";
  if (/^[\w$.:-]+(\s*[,;|]\s*[\w$.:-]+)+$/.test(s)) return "list";
  return "text";
}

// ── tree ────────────────────────────────────────────────────────────────────────────────────────
class Field {
  constructor() { this.count = 0; this.kinds = {}; this.distinct = new Map(); this.overflow = false; this.maxLen = 0; }
  add(value, opts) {
    this.count++;
    const k = kindOf(value);
    this.kinds[k] = (this.kinds[k] || 0) + 1;
    const s = value === null || value === undefined ? "null" : String(value);
    if (s.length > this.maxLen) this.maxLen = s.length;
    const key = s.length > 200 ? s.slice(0, 200) : s;
    const seen = this.distinct.get(key);
    if (seen !== undefined) this.distinct.set(key, seen + 1);
    else if (this.distinct.size < opts.distinctCap) this.distinct.set(key, 1);
    else this.overflow = true;
  }
}

class Node {
  constructor(name, where) {
    this.name = name;
    this.count = 0;            // instances
    this.parentsWith = 0;      // parent instances that have at least one
    this.where = where;        // first occurrence {file, line?}
    this.fields = new Map();   // attributes (XML) or scalar keys (JSON/YAML)
    this.children = new Map();
    this.text = null;          // XML text content
    this.recursive = false;
  }
  child(name, where) {
    let c = this.children.get(name);
    if (!c) { c = new Node(name, where); this.children.set(name, c); }
    return c;
  }
  field(name) {
    let f = this.fields.get(name);
    if (!f) { f = new Field(); this.fields.set(name, f); }
    return f;
  }
}

/**
 * Per-instance bookkeeping while walking: which child names this instance already had (for parentsWith),
 * and the stack of nodes, so a recursive structure (Group inside Group) folds into one node.
 */
class Walker {
  constructor(root, opts) { this.opts = opts; this.stack = [{ node: root, seen: new Set(), text: "" }]; }
  enter(name, where) {
    const top = this.stack[this.stack.length - 1];
    let node = null;
    for (let i = this.stack.length - 1; i > 0; i--) {
      if (this.stack[i].node.name === name) { node = this.stack[i].node; node.recursive = true; break; }
    }
    if (node && !top.node.children.has(name)) top.node.children.set(name, node); // rendered as "↺"
    if (!node) {
      if (this.stack.length > this.opts.maxDepth) node = top.node.child("…", where);
      else node = top.node.child(name, where);
    }
    if (!top.seen.has(node)) { top.seen.add(node); node.parentsWith++; }
    node.count++;
    const frame = { node, seen: new Set(), text: "" };
    this.stack.push(frame);
    return frame;
  }
  leave() { return this.stack.pop(); }
}

async function profileXml(file, rel, root, opts) {
  const w = new Walker(root, opts);
  await readXml(file, {
    open(name, attrs, line) {
      const frame = w.enter(name, { file: rel, line });
      for (const [k, v] of attrs) frame.node.field(k).add(v, opts);
    },
    text(s) {
      if (w.stack.length <= 1) return; // whitespace outside the root element
      const frame = w.stack[w.stack.length - 1];
      if (frame.text.length < 4000) frame.text += s;
    },
    close() {
      if (w.stack.length <= 1) return; // stray close tag
      const frame = w.leave();
      const t = frame.text.replace(/\s+/g, " ").trim();
      if (t) (frame.node.text ??= new Field()).add(t, opts);
    },
  });
}

function walkValue(w, name, value, where) {
  if (Array.isArray(value)) {
    const objects = value.filter((v) => v && typeof v === "object");
    const top = w.stack[w.stack.length - 1].node;
    for (const v of value) if (!v || typeof v !== "object") top.field(`${name}[]`).add(v, w.opts);
    for (const v of objects) walkValue(w, `${name}[]`, v, where);
    return;
  }
  if (value && typeof value === "object") {
    const frame = w.enter(name, where);
    for (const [k, v] of Object.entries(value)) {
      if (v && typeof v === "object") walkValue(w, k, v, where);
      else frame.node.field(k).add(v, w.opts);
    }
    w.leave();
    return;
  }
  w.stack[w.stack.length - 1].node.field(name).add(value, w.opts);
}

function profileData(docs, rel, root, opts) {
  const w = new Walker(root, opts);
  for (const doc of docs) walkValue(w, "$", doc, { file: rel });
}

// ── reference hints ─────────────────────────────────────────────────────────────────────────────
function* allFields(node, trail = [], seen = new Set()) {
  if (seen.has(node)) return;
  seen.add(node);
  const here = [...trail, node.name];
  for (const [name, f] of node.fields) yield { path: here, name, field: f };
  if (node.text) yield { path: here, name: "#text", field: node.text };
  for (const c of node.children.values()) yield* allFields(c, here, seen);
}

const ID_KINDS = ["id", "int", "list", "char"];
const isIdLike = (g) => ID_KINDS.reduce((n, k) => n + (g.kinds[k] || 0), 0) / g.count >= 0.9;

/**
 * Fields grouped by "Element@field" whatever their path: in these formats the same thing is often declared
 * in several places (domains at the root and inside each module), and a reference points at all of them.
 */
function fieldGroups(roots) {
  const groups = new Map();
  for (const root of roots) {
    for (const { path: p, name, field } of allFields(root)) {
      const label = `${p[p.length - 1]}@${name}`;
      let g = groups.get(label);
      if (!g) { g = { label, count: 0, kinds: {}, values: new Map(), overflow: false, paths: new Set() }; groups.set(label, g); }
      g.count += field.count;
      g.overflow ||= field.overflow;
      g.paths.add(p.slice(1).join("/"));
      for (const [k, n] of Object.entries(field.kinds)) g.kinds[k] = (g.kinds[k] || 0) + n;
      for (const [v, n] of field.distinct) g.values.set(v, (g.values.get(v) || 0) + n);
    }
  }
  return [...groups.values()].filter((g) => !g.overflow && g.values.size && isIdLike(g));
}

/**
 * "Field A's values are (almost all) values of field B, and B looks like a key": the usual shape of a
 * reference in a proprietary format (<Ref ent="CLI"/> → <Ent id="CLI">). Lists ("A,B") are split. A key is
 * mostly distinct (≥ 60%: column names repeat across tables and are still what an index list points at).
 */
export function referenceHints(roots, { minRatio = 0.9, keyRatio = 0.6 } = {}) {
  const groups = fieldGroups(roots);
  const keys = groups.filter((g) => g.values.size / g.count >= keyRatio);
  const hints = [];
  for (const src of groups) {
    const values = new Set();
    for (const v of src.values.keys()) for (const part of v.split(/\s*[,;|]\s*/)) if (part) values.add(part);
    if (values.size === 1 && src.count < 2) continue; // one value seen once proves nothing
    if ([...values].every((v) => v.length === 1)) continue; // one-letter codes match any code list
    let best = null;
    for (const key of keys) {
      if (key === src) continue;
      let hit = 0;
      for (const v of values) if (key.values.has(v)) hit++;
      const ratio = hit / values.size;
      if (ratio >= minRatio && (!best || ratio > best.ratio || (ratio === best.ratio && key.values.size < best.key.values.size))) best = { key, ratio };
    }
    if (best) hints.push({ from: src.label, to: best.key.label, ratio: Math.round(best.ratio * 100) / 100, values: values.size, src, key: best.key });
  }
  // A ⊂ B and B ⊂ A: the same set seen from both sides. The reference points at the more unique side (the key:
  // each Dom@id is declared once, a Cpo@dom value repeats).
  const uniq = (g) => g.values.size / g.count;
  const byPair = new Map(hints.map((h) => [`${h.from}→${h.to}`, h]));
  return hints
    .filter((h) => {
      const back = byPair.get(`${h.to}→${h.from}`);
      if (!back) return true;
      return uniq(h.key) > uniq(h.src) || (uniq(h.key) === uniq(h.src) && h.from < h.to);
    })
    .map(({ src, key, ...h }) => h)
    .sort((a, b) => b.values - a.values || a.from.localeCompare(b.from));
}

// ── public API ──────────────────────────────────────────────────────────────────────────────────
/**
 * profileFiles(["estrutura/**\/*.xml"], { cwd }) → { files, bytes, formats: { xml: Node, ... }, hints, opts }
 */
export async function profileFiles(patterns, { cwd = process.cwd(), format, root, ...rest } = {}) {
  const opts = { ...DEFAULTS, ...rest };
  const files = expandInputs(patterns, cwd, { root });
  const roots = {};
  let bytes = 0;
  const errors = [];
  for (const file of files) {
    const fmt = format || detectFormat(file);
    const rel = path.relative(cwd, file).split(path.sep).join("/") || path.basename(file);
    const root = (roots[fmt] ??= new Node(fmt === "xml" ? "(documento)" : "(arquivo)", { file: rel }));
    root.count++;
    bytes += fs.statSync(file).size;
    try {
      if (fmt === "xml") await profileXml(file, rel, root, opts);
      else {
        const src = fs.readFileSync(file, "utf8").replace(/^﻿/, "");
        const docs = fmt === "json" ? [JSON.parse(src)] : parseAllDocuments(src).map((d) => d.toJS());
        profileData(docs, rel, root, opts);
      }
    } catch (e) {
      errors.push({ file: rel, error: e.message });
    }
  }
  return { files: files.map((f) => path.relative(cwd, f).split(path.sep).join("/")), bytes, formats: roots, hints: referenceHints(Object.values(roots)), errors, opts };
}

// ── rendering ───────────────────────────────────────────────────────────────────────────────────
const pct = (n, d) => (d ? `${Math.round((n / d) * 100)}%` : "");
const fmtBytes = (n) => (n >= 1 << 20 ? `${(n / (1 << 20)).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);
const clip = (s, max) => {
  const one = s.replace(/\s+/g, " ");
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
};

function describeField(f, parentCount, opts) {
  const kinds = Object.entries(f.kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => (n === f.count ? k : `${k} ${pct(n, f.count)}`)).join(", ");
  const presence = parentCount && f.count < parentCount ? ` (${pct(f.count, parentCount)})` : "";
  const nDistinct = f.overflow ? `≥${f.distinct.size}` : f.distinct.size;
  const entries = [...f.distinct.entries()];
  let values;
  if (!f.overflow && entries.length <= opts.enumMax && f.count > entries.length) {
    values = `valores: ${entries.sort((a, b) => b[1] - a[1]).map(([v, n]) => `${JSON.stringify(clip(v, opts.valueMax))}×${n}`).join(" ")}`;
  } else {
    values = `ex.: ${entries.slice(0, opts.samples).map(([v]) => JSON.stringify(clip(v, opts.valueMax))).join(", ")}`;
  }
  const len = f.maxLen > opts.valueMax ? ` · até ${f.maxLen} chars` : "";
  const keys = [...f.distinct.keys()];
  const flagValues = keys.every((v) => /^(S|N|Y|T|F|0|1|true|false|sim|n[aã]o|yes|no)$/i.test(v));
  const digitsOnly = keys.every((v) => /^\d$/.test(v));
  const flag = !f.overflow && keys.length <= 2 && flagValues && (!digitsOnly || keys.length === 2) ? " · parece flag" : "";
  return `×${f.count}${presence} · ${kinds} · ${nDistinct} distintos${len}${flag} · ${values}`;
}

function renderNode(node, depth, lines, opts, parent, seen) {
  const pad = "  ".repeat(depth);
  const per = parent && node.parentsWith ? node.count / node.parentsWith : 0;
  const presence = parent && node.parentsWith < parent.count ? ` em ${pct(node.parentsWith, parent.count)} dos pais` : "";
  const multi = per > 1.05 ? ` · ~${per < 10 ? per.toFixed(1) : Math.round(per)} por pai` : "";
  const where = node.where ? `  [${node.where.file}${node.where.line ? `:${node.where.line}` : ""}]` : "";
  lines.push(`${pad}${node.name} ×${node.count}${presence}${multi}${node.recursive ? " · recursivo" : ""}${where}`);
  if (seen.has(node)) return;
  seen.add(node);
  for (const [name, f] of node.fields) lines.push(`${pad}  @${name} ${describeField(f, node.count, opts)}`);
  if (node.text) lines.push(`${pad}  #texto ${describeField(node.text, node.count, opts)}`);
  for (const c of node.children.values()) {
    if (c === node || seen.has(c)) { lines.push(`${pad}  ${c.name} ↺ (mesma estrutura acima)`); continue; }
    renderNode(c, depth + 1, lines, opts, node, seen);
  }
}

/** Compact, line-oriented text: the form meant to be read by an AI (or a person). */
export function renderProfile(p) {
  const lines = [`Perfil de ${p.files.length} arquivo(s) · ${fmtBytes(p.bytes)} · formatos: ${Object.keys(p.formats).join(", ") || "—"}`];
  lines.push("Legenda: ×N ocorrências · (N%) presença no elemento pai · @campo atributo/chave escalar · #texto conteúdo de texto · [arquivo:linha] primeira ocorrência");
  for (const [fmt, root] of Object.entries(p.formats)) {
    lines.push("", `── ${fmt} ──`);
    const seen = new Set([root]);
    for (const c of root.children.values()) renderNode(c, 0, lines, p.opts, null, seen);
    for (const [name, f] of root.fields) lines.push(`@${name} ${describeField(f, root.count, p.opts)}`);
  }
  if (p.hints.length) {
    lines.push("", "── possíveis referências (valores de A ⊂ chave B) ──");
    for (const h of p.hints) lines.push(`${h.from} → ${h.to}  (${pct(h.ratio, 1)} de ${h.values} valores)`);
  }
  if (p.errors.length) {
    lines.push("", "── erros ──");
    for (const e of p.errors) lines.push(`${e.file}: ${e.error}`);
  }
  return lines.join("\n");
}

function nodeJson(node, opts, seen = new Set()) {
  const fieldJson = (f) => ({
    count: f.count, kinds: f.kinds, distinct: f.overflow ? `>=${f.distinct.size}` : f.distinct.size, maxLen: f.maxLen,
    values: [...f.distinct.entries()].slice(0, Math.max(opts.samples, opts.enumMax)).map(([v, n]) => ({ value: clip(v, opts.valueMax), count: n })),
  });
  const out = { name: node.name, count: node.count, parentsWith: node.parentsWith, where: node.where };
  if (node.recursive) out.recursive = true;
  if (seen.has(node)) return { ...out, ref: "recursive" };
  seen.add(node);
  if (node.fields.size) out.fields = Object.fromEntries([...node.fields].map(([k, f]) => [k, fieldJson(f)]));
  if (node.text) out.text = fieldJson(node.text);
  if (node.children.size) out.children = [...node.children.values()].map((c) => nodeJson(c, opts, seen));
  return out;
}

export function profileToJson(p) {
  return {
    files: p.files, bytes: p.bytes, errors: p.errors, hints: p.hints,
    formats: Object.fromEntries(Object.entries(p.formats).map(([k, root]) => [k, nodeJson(root, p.opts)])),
  };
}
