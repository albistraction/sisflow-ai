/**
 * Compares a canonical schema (sisflow.kb.schema/1) with real DDL: the check that tells whether an adapter got a
 * proprietary format right. The DDL reader is deliberately forgiving (Postgres, SQL Server, Oracle, MySQL dialects):
 * CREATE TABLE with inline and table constraints, and ALTER TABLE … ADD [CONSTRAINT] PRIMARY/FOREIGN KEY.
 */

const strip = (sql) => sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
const unquote = (name) => name.trim().replace(/^[["`]|["`\]]$/g, "");
const lastName = (qualified) => unquote(qualified.split(".").pop());
const cols = (list) => list.split(",").map((c) => lastName(c.trim().split(/\s+/)[0])).filter(Boolean);

/** Splits on `sep` at nesting depth 0, outside quotes. */
function splitTop(text, sep) {
  const out = [];
  let depth = 0, quote = "", cur = "";
  for (const c of text) {
    if (quote) { if (c === quote) quote = ""; cur += c; continue; }
    if (c === "'" || c === "\"" || c === "`") quote = c;
    else if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === sep && depth === 0) { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

/** Content of the parenthesis opened at `open`. */
function group(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && --depth === 0) return { inner: text.slice(open + 1, i), end: i + 1 };
  }
  return null;
}

const STOP = /^(NOT|NULL|DEFAULT|PRIMARY|REFERENCES|CONSTRAINT|CHECK|UNIQUE|COLLATE|IDENTITY|GENERATED|AUTO_INCREMENT|AUTOINCREMENT|ENCODE|COMMENT|ON)$/i;

export function parseDdl(sql) {
  const tables = new Map();
  const table = (name) => {
    const key = lastName(name).toLowerCase();
    if (!tables.has(key)) tables.set(key, { name: lastName(name), columns: new Map(), primaryKey: [], foreignKeys: [] });
    return tables.get(key);
  };
  for (const raw of splitTop(strip(sql), ";")) {
    const stmt = raw.trim();
    let m = /^CREATE\s+(?:GLOBAL\s+|LOCAL\s+)?(?:TEMPORARY\s+|TEMP\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([^\s(]+)\s*\(/i.exec(stmt);
    if (m) {
      const t = table(m[1]);
      const g = group(stmt, m[0].length - 1);
      if (!g) continue;
      for (const item of splitTop(g.inner, ",")) {
        const def = item.trim();
        const upper = def.toUpperCase();
        let c;
        if ((c = /^(?:CONSTRAINT\s+\S+\s+)?PRIMARY\s+KEY\s*(?:CLUSTERED\s*|NONCLUSTERED\s*)?\(([^)]*)\)/i.exec(def))) { t.primaryKey = cols(c[1]); continue; }
        if ((c = /^(?:CONSTRAINT\s+\S+\s+)?FOREIGN\s+KEY\s*\(([^)]*)\)\s*REFERENCES\s+([^\s(]+)\s*\(([^)]*)\)/i.exec(def))) {
          t.foreignKeys.push({ columns: cols(c[1]), table: lastName(c[2]), refColumns: cols(c[3]) }); continue;
        }
        if (/^(CONSTRAINT|UNIQUE|CHECK|INDEX|KEY|EXCLUDE|PERIOD)\b/.test(upper)) continue;
        const tokens = def.split(/\s+/);
        const name = unquote(tokens[0]);
        const typeParts = [];
        let i = 1;
        for (; i < tokens.length && !STOP.test(tokens[i]); i++) typeParts.push(tokens[i]);
        const rest = tokens.slice(i).join(" ");
        const inlinePk = /\bPRIMARY\s+KEY\b/i.test(rest);
        t.columns.set(name.toLowerCase(), { name, type: typeParts.join(" "), nullable: !/\bNOT\s+NULL\b/i.test(rest) && !inlinePk });
        if (inlinePk) t.primaryKey = [name];
        const ref = /\bREFERENCES\s+([^\s(]+)\s*\(([^)]*)\)/i.exec(rest);
        if (ref) t.foreignKeys.push({ columns: [name], table: lastName(ref[1]), refColumns: cols(ref[2]) });
      }
      continue;
    }
    m = /^ALTER\s+TABLE\s+(?:ONLY\s+)?(?:IF\s+EXISTS\s+)?([^\s]+)\s+ADD\s+(?:CONSTRAINT\s+\S+\s+)?(PRIMARY\s+KEY|FOREIGN\s+KEY)\s*(?:CLUSTERED\s*|NONCLUSTERED\s*)?\(([^)]*)\)(?:\s*REFERENCES\s+([^\s(]+)\s*\(([^)]*)\))?/i.exec(stmt);
    if (m) {
      const t = table(m[1]);
      if (/^PRIMARY/i.test(m[2])) t.primaryKey = cols(m[3]);
      else if (m[4]) t.foreignKeys.push({ columns: cols(m[3]), table: lastName(m[4]), refColumns: cols(m[5] || "") });
    }
  }
  return tables;
}

const ALIASES = [
  [/^int4$|^integer$/, "int"], [/^int8$/, "bigint"], [/^int2$/, "smallint"], [/^bool$/, "boolean"],
  [/^character varying/, "varchar"], [/^nvarchar/, "varchar"], [/^varchar2/, "varchar"], [/^character\b/, "char"], [/^nchar/, "char"],
  [/^decimal/, "numeric"], [/^number/, "numeric"], [/^timestamp without time zone/, "timestamp"], [/^datetime2?$/, "timestamp"],
  [/^timestamp with time zone|^timestamptz/, "timestamptz"], [/^double precision|^float8/, "double"], [/^ntext|^clob|^longtext/, "text"],
];

export function normalizeType(type) {
  let t = String(type || "").toLowerCase().replace(/\s+/g, " ").replace(/\s*\(\s*/g, "(").replace(/\s*,\s*/g, ",").replace(/\s*\)/g, ")").trim();
  for (const [re, to] of ALIASES) if (re.test(t)) { t = t.replace(re, to); break; }
  return t;
}

/** Report of what differs. `ok` is true when tables, columns, types, nullability, PKs and FKs all match. */
export function compareSchema(schema, ddlText, { database } = {}) {
  const dbs = schema.databases || [];
  const db = database ? dbs.find((d) => d.name === database) : dbs[0];
  if (!db) throw new Error(database ? `Banco "${database}" não está no schema.` : "O schema não tem bancos.");
  const ddl = parseDdl(ddlText);
  const report = { tables: { schema: db.tables.length, ddl: ddl.size, matched: 0 }, onlyInSchema: [], onlyInDdl: [], differences: [] };
  const seen = new Set();
  for (const t of db.tables) {
    const key = t.name.toLowerCase();
    const real = ddl.get(key);
    if (!real) { report.onlyInSchema.push(t.name); continue; }
    seen.add(key);
    const diffs = [];
    const cols = new Map(t.columns.map((c) => [c.name.toLowerCase(), c]));
    for (const [k, c] of cols) {
      const r = real.columns.get(k);
      if (!r) { diffs.push(`coluna ${c.name} só no schema`); continue; }
      if (normalizeType(c.type) !== normalizeType(r.type)) diffs.push(`${c.name}: tipo ${c.type} ≠ ${r.type}`);
      if (Boolean(c.nullable) !== r.nullable) diffs.push(`${c.name}: ${c.nullable ? "aceita nulo" : "obrigatória"} no schema, ${r.nullable ? "aceita nulo" : "obrigatória"} no DDL`);
    }
    for (const [k, r] of real.columns) if (!cols.has(k)) diffs.push(`coluna ${r.name} só no DDL`);
    const pkA = (t.primaryKey || []).map((x) => x.toLowerCase()).join(","), pkB = real.primaryKey.map((x) => x.toLowerCase()).join(",");
    if (pkA !== pkB) diffs.push(`chave primária (${t.primaryKey?.join(", ") || "—"}) ≠ (${real.primaryKey.join(", ") || "—"})`);
    const fkKey = (cs, tb) => `${cs.map((x) => x.toLowerCase()).join(",")}→${tb.toLowerCase()}`;
    const fkA = new Set((t.foreignKeys || []).filter((f) => f.enforced !== false).map((f) => fkKey(f.columns, f.references.table)));
    const fkB = new Set(real.foreignKeys.map((f) => fkKey(f.columns, f.table)));
    for (const f of fkA) if (!fkB.has(f)) diffs.push(`FK ${f} só no schema`);
    for (const f of fkB) if (!fkA.has(f)) diffs.push(`FK ${f} só no DDL`);
    if (diffs.length) report.differences.push({ table: t.name, problems: diffs });
    else report.tables.matched++;
  }
  for (const [k, r] of ddl) if (!seen.has(k)) report.onlyInDdl.push(r.name);
  report.ok = !report.onlyInSchema.length && !report.onlyInDdl.length && !report.differences.length;
  return report;
}

export function renderComparison(r) {
  const lines = [`${r.ok ? "✔" : "✖"} ${r.tables.matched} de ${r.tables.schema} tabela(s) do schema batem com o DDL (${r.tables.ddl} no DDL).`];
  if (r.onlyInSchema.length) lines.push(`Só no schema (${r.onlyInSchema.length}): ${r.onlyInSchema.join(", ")}`);
  if (r.onlyInDdl.length) lines.push(`Só no DDL (${r.onlyInDdl.length}): ${r.onlyInDdl.join(", ")}`);
  for (const d of r.differences) lines.push(`${d.table}:`, ...d.problems.map((p) => `  - ${p}`));
  return lines.join("\n");
}
