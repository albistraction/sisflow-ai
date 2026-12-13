import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseDdl, compareSchema, normalizeType } from "../src/kb/compare.js";
import { checkDocs, buildIndex, parseDoc } from "../src/kb/docs.js";
import { initKb, skeleton, SYNC_SCRIPT, githubWorkflow } from "../src/kb/init.js";
import { kbContext, kbFiles } from "../src/kb/project.js";
import { loadTemplate } from "../src/kb/template.js";
import { syncPull, syncPush } from "../src/kb/sync.js";
import { resolveFolderAccess, resolveRepoFolder } from "../src/folders.js";
import { runKb } from "../src/kb/cli.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(here, "fixtures", "kb", "dicdados");
const schema = () => JSON.parse(fs.readFileSync(path.join(FIX, "esperado", "schema.json"), "utf8"));
const ddl = () => fs.readFileSync(path.join(FIX, "esperado", "ddl.sql"), "utf8");

function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sf-kbrepo-"));
  execFileSync("git", ["init", "-q", dir]);
  execFileSync("git", ["-C", dir, "remote", "add", "origin", "https://github.com/Acme/ERP.git"]);
  return dir;
}

test("compare: the fixture's expected schema matches the generator's DDL", () => {
  const r = compareSchema(schema(), ddl());
  assert.equal(r.ok, true, JSON.stringify(r, null, 2));
  assert.equal(r.tables.matched, 5);
});

test("compare: reports missing tables, columns, types, nullability, keys and FKs", () => {
  const s = schema();
  const nota = s.databases[0].tables.find((t) => t.name === "TB_NOTA");
  nota.columns.find((c) => c.name === "VL_TOT").type = "numeric(12,2)";
  nota.columns.find((c) => c.name === "NR_CPF_DEST").nullable = false;
  nota.foreignKeys = [];
  s.databases[0].tables = s.databases[0].tables.filter((t) => t.name !== "TB_PRODUTO");
  s.databases[0].tables.find((t) => t.name === "TB_CLI").columns.push({ name: "QT_PED_ABE", type: "integer", nullable: true });
  const r = compareSchema(s, ddl());
  assert.equal(r.ok, false);
  assert.deepEqual(r.onlyInDdl, ["TB_PRODUTO"]);
  const problems = Object.fromEntries(r.differences.map((d) => [d.table, d.problems]));
  assert.ok(problems.TB_NOTA.some((p) => /VL_TOT: tipo numeric\(12,2\) ≠ numeric\(15,2\)/.test(p)));
  assert.ok(problems.TB_NOTA.some((p) => /NR_CPF_DEST: obrigatória no schema/.test(p)));
  assert.ok(problems.TB_NOTA.some((p) => /FK cd_ped→tb_ped só no DDL/.test(p)));
  assert.ok(problems.TB_CLI.some((p) => /coluna QT_PED_ABE só no schema/.test(p)));
});

test("compare: reads other dialects (quoted names, inline keys, SQL Server, Oracle)", () => {
  const t = parseDdl(`CREATE TABLE [dbo].[Cliente] ([Id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY, [Nome] NVARCHAR(100) NULL, [Tipo] CHAR(1) NOT NULL DEFAULT 'F');
    CREATE TABLE "public"."pedido" ("id" bigint primary key, "cliente_id" int not null references "public"."Cliente"("Id"), total NUMBER(15, 2));
    -- comentário; com ponto e vírgula
    ALTER TABLE ONLY pedido ADD CONSTRAINT fk_x FOREIGN KEY (cliente_id) REFERENCES Cliente (Id);`);
  const cli = t.get("cliente");
  assert.deepEqual(cli.primaryKey, ["Id"]);
  assert.equal(cli.columns.get("nome").type, "NVARCHAR(100)");
  assert.equal(cli.columns.get("nome").nullable, true);
  assert.equal(cli.columns.get("tipo").nullable, false);
  const ped = t.get("pedido");
  assert.equal(ped.columns.get("total").type, "NUMBER(15, 2)");
  assert.equal(ped.foreignKeys.length, 2);
  assert.equal(normalizeType("NUMBER(15, 2)"), normalizeType("decimal(15,2)"));
  assert.equal(normalizeType("character varying(10)"), normalizeType("VARCHAR2(10)"));
  assert.equal(normalizeType("int4"), normalizeType("INTEGER"));
});

test("init: prepares the repository once, never overwriting", async () => {
  const dir = repo();
  const created = initKb(dir, { name: "ERP Acme", action: true, copyTemplate: true });
  for (const f of [".sisflow/kb.yml", "docs/kb/README.md", "docs/kb/glossary.md", ".github/workflows/sisflow-kb.yml", ".sisflow/kb/sync.mjs", ".sisflow/kb/template/template.yml", ".sisflow/kb/template/examples/flow.md"])
    assert.ok(created.includes(f), f);
  fs.writeFileSync(path.join(dir, "docs/kb/README.md"), "# Meu texto");
  assert.deepEqual(initKb(dir, { name: "ERP Acme", action: true }), []);
  assert.equal(fs.readFileSync(path.join(dir, "docs/kb/README.md"), "utf8"), "# Meu texto");
  const ctx = await kbContext(dir);
  assert.equal(ctx.slug, "github.com/acme/erp");
  assert.equal(ctx.root, "docs/kb");
  assert.equal(loadTemplate(ctx.config.template, dir).source, "repositório");
  execFileSync(process.execPath, ["--check", path.join(dir, ".sisflow/kb/sync.mjs")]);
  assert.match(githubWorkflow("docs/kb"), /head\.repo\.full_name == github\.repository/); // no secrets for fork PRs
});

test("check and index follow the template", () => {
  const dir = repo();
  initKb(dir, { name: "ERP" });
  const kb = path.join(dir, "docs/kb");
  const tpl = loadTemplate("sisflow/padrao@1").template;
  const flow = tpl.docTypes.find((t) => t.type === "flow");
  fs.mkdirSync(path.join(kb, "flows"), { recursive: true });
  fs.writeFileSync(path.join(kb, "flows/emissao.md"), skeleton(flow, { id: "emissao", title: "Emissão", extra: { module: "fat", entrypoints: ["POST /x"], confidence: "alta" } })
    + "\nVeja [a tabela](../database/principal/fat/TB_NOTA.md).\n");
  fs.writeFileSync(path.join(kb, "flows/ruim.md"), "---\ntype: flow\nconfidence: talvez\n---\n# Ruim\n");
  const problems = checkDocs(kbFiles(kb), tpl).map((p) => `${p.path}: ${p.problem}`);
  assert.ok(problems.includes("flows/emissao.md: link quebrado: ../database/principal/fat/TB_NOTA.md"), problems.join("\n"));
  assert.ok(problems.includes('flows/ruim.md: frontmatter: falta "module"'));
  assert.ok(problems.includes('flows/ruim.md: frontmatter: "confidence" deve ser alta | media | baixa'));
  assert.ok(problems.includes('flows/ruim.md: falta a seção "Linha do tempo"'));
  assert.ok(!problems.some((p) => p.startsWith("flows/emissao.md: falta")), problems.join("\n"));
  const index = buildIndex(kbFiles(kb), tpl);
  assert.match(index, /## Fluxo\n\n- \[Emissão\]\(flows\/emissao\.md\)/);
  assert.equal(parseDoc(index).meta.type, "index");
});

test("sync: pushes the KB folder and pulls pending documents only inside it", async () => {
  const dir = repo();
  initKb(dir, { name: "ERP" });
  const calls = [];
  const api = {
    kbResolve: async (slug) => { calls.push(["resolve", slug]); return { projectId: "p1" }; },
    kbSync: async (id, body) => { calls.push(["sync", id, body.files.map((f) => f.path)]); return { created: 2, updated: 0, unchanged: 0, deleted: 0, conflicts: [], invalid: [] }; },
    kbPending: async () => [
      { path: "database/principal/README.md", content: "# Banco", deleted: false, version: 1 },
      { path: "glossary.md", content: null, deleted: true, version: 3 },
      { path: "../../fora.md", content: "x", deleted: false, version: 1 },
    ],
    kbAck: async (id, items) => calls.push(["ack", items.length]),
  };
  const ctx = await kbContext(dir, api);
  assert.equal(ctx.projectId, "p1");
  await syncPush(api, ctx);
  assert.deepEqual(calls.find((c) => c[0] === "sync")[2].sort(), ["README.md", "glossary.md"]);
  const r = await syncPull(api, ctx, { ack: true });
  assert.deepEqual(r.written, ["database/principal/README.md"]);
  assert.deepEqual(r.removed, ["glossary.md"]);
  assert.ok(!fs.existsSync(path.join(dir, "fora.md")) && !fs.existsSync(path.join(dir, "..", "fora.md")));
  assert.deepEqual(calls.at(-1), ["ack", 3]);
});

test("cli: kb compare and kb check report through the exit code", async () => {
  const lines = [];
  const previous = process.exitCode;
  await runKb(["compare", path.join(FIX, "esperado", "schema.json"), path.join(FIX, "esperado", "ddl.sql")], (l) => lines.push(l));
  assert.match(lines.pop(), /✔ 5 de 5 tabela\(s\)/);
  process.exitCode = previous;
  await assert.rejects(runKb(["sync"], () => {}, {}), /sisflow-agent login/);
});

test("folder access REPO opens a repository mapped on this runner", () => {
  const clone = fs.mkdtempSync(path.join(os.tmpdir(), "sf-gerador-"));
  const repos = { "github.com/acme/gerador-estrutura": clone, "github.com/acme/erp": os.tmpdir() };
  for (const ref of ["github.com/acme/gerador-estrutura", "acme/gerador-estrutura", "gerador-estrutura", "Gerador-Estrutura.git"])
    assert.equal(resolveRepoFolder(ref, repos), path.resolve(clone), ref);
  assert.equal(resolveFolderAccess({ folder: "REPO", subfolder: "gerador-estrutura" }, { repos }), path.resolve(clone));
  assert.throws(() => resolveRepoFolder("outro", repos), /não está mapeado/);
  assert.throws(() => resolveRepoFolder("", repos), /Informe o repositório/);
  assert.throws(() => resolveRepoFolder("estrutura", repos), /não está mapeado/); // a suffix must be a whole path segment
});

test("the sync script of the Action is standalone and valid", () => {
  assert.doesNotMatch(SYNC_SCRIPT, /^import .* from "(?!node:)/m);
  assert.match(SYNC_SCRIPT, /\/agent\/v1\/kb/);
});
