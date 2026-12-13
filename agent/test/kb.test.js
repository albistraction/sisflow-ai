import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse as parseYaml } from "yaml";
import { readXml } from "../src/kb/xml-stream.js";
import { profileFiles, renderProfile, profileToJson, kindOf } from "../src/kb/profile.js";
import { expandInputs, globToRegExp } from "../src/kb/files.js";
import { validate, loadSpec } from "../src/kb/json-schema.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(here, "fixtures", "kb", "dicdados");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sf-kb-"));
const write = (name, content, enc = "utf8") => { const p = path.join(tmp, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, content, enc); return p; };

async function events(file, chunkSize) {
  const out = [];
  await readXml(file, {
    open: (n, a, line) => out.push(["open", n, a, line]),
    close: (n) => out.push(["close", n]),
    text: (t) => { const last = out[out.length - 1]; if (last?.[0] === "text") last[1] += t; else out.push(["text", t]); },
  }, { chunkSize });
  return out.filter((e) => e[0] !== "text" || e[1].trim()).map((e) => (e[0] === "text" ? ["text", e[1].trim()] : e));
}

test("xml reader: same events whatever the chunk size, entities, CDATA, comments, DOCTYPE", async () => {
  const f = write("a.xml", `<?xml version="1.0"?>\n<!DOCTYPE r [<!ENTITY x "y">]>\n<r a="1 &amp; 2" b='x>y'>\n  <!-- <nao> -->\n  <c/><c k="&#233;"/>\n  <t>a &lt; b<![CDATA[ <cru> ]]></t>\n</r>\n`);
  const big = await events(f, 1 << 20);
  for (const size of [1, 3, 7, 16]) assert.deepEqual(await events(f, size), big, `chunk ${size}`);
  assert.deepEqual(big.filter((e) => e[0] === "open").map((e) => [e[1], e[2], e[3]]), [
    ["r", [["a", "1 & 2"], ["b", "x>y"]], 3], ["c", [], 5], ["c", [["k", "é"]], 5], ["t", [], 6],
  ]);
  assert.deepEqual(big.find((e) => e[0] === "text"), ["text", "a < b <cru>"]);
});

test("xml reader: honours the declared ISO-8859-1 encoding (legacy files)", async () => {
  const ev = await events(path.join(FIX, "estrutura", "cadastros.xml"), 64);
  const val = ev.find((e) => e[0] === "open" && e[1] === "Val" && e[2][0][1] === "F");
  assert.equal(val[2][1][1], "Física");
});

test("value kinds", () => {
  assert.deepEqual(["10", "15.2", "S", "true", "2026-01-02", "CD_CLI", "CD_CLI,DT_EMI", "Nome do cliente", "", null].map(kindOf),
    ["int", "decimal", "char", "bool", "date", "id", "list", "text", "empty", "null"]);
});

test("profile of an unknown XML format shows its structure and finds its references", async () => {
  const p = await profileFiles(["estrutura"], { cwd: FIX });
  assert.deepEqual(p.files, ["estrutura/cadastros.xml", "estrutura/dicionario.xml", "estrutura/faturamento.xml"]);
  assert.deepEqual(p.errors, []);
  const text = renderProfile(p);
  assert.match(text, /Cpo ×30 · ~6\.0 por pai/);
  assert.match(text, /@calc ×2 \(7%\) · char · 1 distintos · parece flag/);
  assert.match(text, /@t ×30 · char · 4 distintos · valores: "N"×18 "C"×9 "M"×2 "D"×1/);
  assert.match(text, /Ref ×4 em 13% dos pais {2}\[estrutura\/faturamento\.xml:20\]/);
  assert.deepEqual(p.hints.map((h) => `${h.from} → ${h.to}`).sort(), [
    "Cpo@dom → Dom@id", "Ent@herda → EntBase@id", "Idx@cpos → Cpo@n", "Ref@ent → Ent@id",
  ]);
  const json = profileToJson(p);
  assert.equal(json.formats.xml.children.find((c) => c.name === "Mod").count, 2);
});

test("profile folds recursive structures and reads JSON and YAML", async () => {
  write("rec/menu.xml", "<menu><grupo n='a'><grupo n='b'><item id='1'/></grupo></grupo><grupo n='c'/></menu>");
  write("data/a.json", JSON.stringify({ tabelas: [{ nome: "T1", colunas: [{ nome: "C1", tipo: "int" }, { nome: "C2", tipo: "text" }] }], versao: 2 }));
  write("data/b.yaml", "tabelas:\n  - nome: T2\n    colunas:\n      - { nome: C1, tipo: int }\n---\ntabelas: []\n");
  const rec = await profileFiles(["rec"], { cwd: tmp });
  const text = renderProfile(rec);
  assert.match(text, /grupo ×3.*recursivo/);
  assert.match(text, /grupo ↺/);
  const data = await profileFiles(["data/*.{json,yaml}"], { cwd: tmp });
  assert.deepEqual(Object.keys(data.formats).sort(), ["json", "yaml"]);
  const json = renderProfile(data);
  assert.match(json, /colunas\[\] ×2/);
  assert.match(json, /@tipo ×2 · id · 2 distintos/);
});

test("profile streams a large file without loading it", async () => {
  const f = path.join(tmp, "grande.xml");
  const out = fs.createWriteStream(f);
  out.write("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<Dic>\n");
  for (let i = 0; i < 40_000; i++) {
    out.write(`  <Ent id="E${i}" tab="TB_${i}">\n`);
    for (let c = 0; c < 5; c++) out.write(`    <Cpo n="C${c}" t="${c % 2 ? "N" : "C"}" tam="${c + 1}"/>\n`);
    out.write(`    <Ref ent="E${(i * 7) % 40_000}"/>\n  </Ent>\n`);
  }
  out.end("</Dic>\n");
  await new Promise((r) => out.on("finish", r));
  const started = Date.now();
  const p = await profileFiles([f], { cwd: tmp });
  const text = renderProfile(p);
  assert.match(text, /Ent ×40000/);
  assert.match(text, /Cpo ×200000 · ~5\.0 por pai/);
  assert.match(text, /@id ×40000 · id · ≥2000 distintos/); // distinct values are capped, not stored
  assert.ok(text.split("\n").length < 40, "the profile stays small");
  assert.ok(Date.now() - started < 20_000);
});

test("inputs: paths, folders and globs; a pattern that matches nothing is an error", () => {
  assert.ok(globToRegExp("**/*.xml").test("a/b/c.xml"));
  assert.ok(globToRegExp("**/*.xml").test("c.xml"));
  assert.ok(!globToRegExp("*.xml").test("a/c.xml"));
  assert.deepEqual(expandInputs(["estrutura/**/*.xml"], FIX).map((f) => path.basename(f)), ["cadastros.xml", "dicionario.xml", "faturamento.xml"]);
  assert.throws(() => expandInputs(["nada/*.xml"], FIX), /Nenhum arquivo/);
  assert.throws(() => expandInputs(["nao-existe.xml"], FIX), /Não encontrado/);
});

test("specs: the fixture recipe, its expected schema and the built-in template are valid", () => {
  const schema = JSON.parse(fs.readFileSync(path.join(FIX, "esperado", "schema.json"), "utf8"));
  assert.deepEqual(validate(loadSpec("schema"), schema), []);
  assert.deepEqual(validate(loadSpec("recipe"), parseYaml(fs.readFileSync(path.join(FIX, "receita.yml"), "utf8"))), []);
  const tplDir = path.join(here, "..", "kb", "templates", "sisflow-padrao");
  const tpl = parseYaml(fs.readFileSync(path.join(tplDir, "template.yml"), "utf8"));
  assert.deepEqual(validate(loadSpec("template"), tpl), []);
  for (const t of tpl.docTypes) if (t.example) assert.ok(fs.existsSync(path.join(tplDir, t.example)), t.example);
});

test("specs: the validator rejects what an adapter must not emit, and allows x- extensions", () => {
  const spec = loadSpec("schema");
  const base = { specVersion: "sisflow.kb.schema/1", source: { adapter: "a@1", generatedAt: "2026-01-01T00:00:00Z" }, databases: [{ name: "db", tables: [{ name: "T", columns: [{ name: "C", type: "int", nullable: true, "x-meu": { qualquer: 1 } }] }] }] };
  assert.deepEqual(validate(spec, base), []);
  const bad = structuredClone(base);
  delete bad.databases[0].tables[0].columns[0].nullable;
  bad.databases[0].tables[0].apelido = "x";
  bad.databases[0].tables[0].foreignKeys = [{ columns: [], references: { table: "U", columns: ["ID"] } }];
  bad.specVersion = "outra";
  const errors = validate(spec, bad);
  assert.ok(errors.some((e) => /columns\[0\]: falta "nullable"/.test(e)), errors.join("\n"));
  assert.ok(errors.some((e) => /apelido: campo não previsto/.test(e)));
  assert.ok(errors.some((e) => /foreignKeys\[0\]\.columns: precisa de ao menos 1/.test(e)));
  assert.ok(errors.some((e) => /^\$\.specVersion/.test(e)));
});

test("fixture: the generator is deterministic and the expected schema matches the DDL it produces", async () => {
  const { gerar } = await import(pathToFileURL(path.join(FIX, "gerador", "gerar-ddl.js")).href);
  const ddl = gerar(path.join(FIX, "estrutura"));
  assert.equal(ddl, fs.readFileSync(path.join(FIX, "esperado", "ddl.sql"), "utf8").replace(/\r\n/g, "\n"));

  const fromDdl = {};
  for (const m of ddl.matchAll(/CREATE TABLE (\w+) \(\n([\s\S]*?)\n\);/g)) {
    fromDdl[m[1]] = m[2].split(",\n").map((l) => l.trim()).filter((l) => !l.startsWith("CONSTRAINT"))
      .map((l) => { const [name, ...rest] = l.split(" "); const def = rest.join(" "); return [name, def.split(/ NOT NULL| DEFAULT/)[0], !def.includes("NOT NULL")]; });
  }
  const schema = JSON.parse(fs.readFileSync(path.join(FIX, "esperado", "schema.json"), "utf8"));
  const fromSchema = Object.fromEntries(schema.databases[0].tables.map((t) => [t.name, t.columns.map((c) => [c.name, c.type, c.nullable])]));
  assert.deepEqual(fromSchema, fromDdl);
  const fks = [...ddl.matchAll(/ALTER TABLE (\w+) ADD CONSTRAINT \w+ FOREIGN KEY \((\w+)\) REFERENCES (\w+)/g)].map((m) => `${m[1]}.${m[2]}→${m[3]}`).sort();
  assert.deepEqual(schema.databases[0].tables.flatMap((t) => (t.foreignKeys || []).map((f) => `${t.name}.${f.columns[0]}→${f.references.table}`)).sort(), fks);
});

test("inputs: with a root, nothing outside it is read (MCP inside a run)", async () => {
  const outside = write("fora/segredo.xml", "<s k='v'/>");
  const inside = path.join(tmp, "dentro");
  fs.mkdirSync(inside, { recursive: true });
  fs.writeFileSync(path.join(inside, "ok.xml"), "<ok/>");
  assert.equal((await profileFiles(["ok.xml"], { cwd: inside, root: inside })).files.length, 1);
  await assert.rejects(profileFiles([outside], { cwd: inside, root: inside }), /Fora da pasta permitida/);
  await assert.rejects(profileFiles(["../fora/*.xml"], { cwd: inside, root: inside }), /Fora da pasta permitida/);
});

test("cli: kb validate picks the spec from specVersion and reports problems", async () => {
  const { runKb, positionals } = await import("../src/kb/cli.js");
  assert.deepEqual(positionals(["a", "--out", "x.txt", "--json", "b", "--samples", "3"]), ["a", "b"]);
  const lines = [];
  const log = (l) => lines.push(l);
  const previous = process.exitCode;
  await runKb(["validate", path.join(FIX, "receita.yml")], log);
  assert.match(lines.pop(), /segue a especificação recipe/);
  const bad = write("ruim.json", JSON.stringify({ specVersion: "sisflow.kb.schema/1", source: { adapter: "x", generatedAt: "2026-01-01T00:00:00Z" }, databases: [] }));
  await runKb(["validate", bad], log);
  assert.equal(process.exitCode, 1);
  assert.match(lines.join("\n"), /databases: precisa de ao menos 1/);
  process.exitCode = previous;
});
