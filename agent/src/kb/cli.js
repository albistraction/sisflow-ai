import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { profileFiles, renderProfile, profileToJson } from "./profile.js";
import { validate, loadSpec } from "./json-schema.js";
import { kbContext, kbFiles } from "./project.js";
import { loadTemplate, specText } from "./template.js";
import { checkDocs, buildIndex } from "./docs.js";
import { syncPush, syncPull } from "./sync.js";
import { compareSchema, renderComparison } from "./compare.js";
import { initKb } from "./init.js";

export const KB_HELP = `sisflow-agent kb — base de conhecimento do projeto

Preparar e manter (rode dentro do repositório):
  kb init [--name "Nome"] [--action] [--copy-template]
      Cria .sisflow/kb.yml e a pasta da KB (docs/kb) com visão geral e glossário. --action adiciona a GitHub Action
      que espelha a KB no SisFlow a cada push na main (e, opcional, atualiza a doc com IA em cada PR).
      --copy-template copia o modelo para .sisflow/kb/template/ para você personalizar.
  kb check                 confere os documentos contra o modelo (seções, frontmatter, links quebrados)
  kb index                 gera INDEX.md: todos os documentos por tipo, com o resumo de cada um
  kb template [--part schema-spec|recipe-spec]   mostra o modelo de documentação (ou uma especificação)

SisFlow:
  kb sync                  envia a pasta da KB ao SisFlow (espelho da branch atual; use na main)
  kb pull [--ack]          traz para o repositório o que foi editado no SisFlow ou gerado do schema
  kb schema push <schema.json>   envia um schema canônico; o SisFlow gera os documentos do banco
  kb search <texto>        busca na documentação do projeto (ou de todos, com --all)

Formatos e adaptadores:
  kb profile <arquivos|pastas|globs...> [--json] [--out arquivo] [--samples N] [--format xml|json|yaml]
      Perfil estrutural de um formato desconhecido (ex.: o XML que gera o banco), lido em streaming.
  kb validate <arquivo.json|.yml> [--spec schema|recipe|template]
      Confere um schema canônico, uma receita de fonte ou um modelo de documentação contra a especificação.
  kb compare <schema.json> <ddl.sql> [--database nome] [--json]
      Compara um schema canônico com o DDL real: tabelas, colunas, tipos, nulos, chaves e FKs.`;

const VALUE_FLAGS = new Set(["--out", "--samples", "--format", "--spec", "--cwd", "--name", "--database", "--part", "--limit"]);

/** Positional arguments, skipping flags and the values of flags that take one. */
export function positionals(args) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    if (VALUE_FLAGS.has(args[i])) i++;
    else if (!args[i].startsWith("--")) out.push(args[i]);
  }
  return out;
}

const flag = (args, name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };

const SPEC_BY_VERSION = { "sisflow.kb.schema/1": "schema", "sisflow.kb.recipe/1": "recipe", "sisflow.kb.template/1": "template" };

export function readDocument(file) {
  const src = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  return /\.ya?ml$/i.test(file) ? parseYaml(src) : JSON.parse(src);
}

/** Validates a KB document; the spec comes from --spec or from its specVersion. */
export function validateFile(file, spec) {
  const doc = readDocument(file);
  const name = spec || SPEC_BY_VERSION[doc?.specVersion];
  if (!name) throw new Error(`Não sei qual especificação usar: informe --spec (specVersion "${doc?.specVersion ?? "ausente"}").`);
  return { spec: name, errors: validate(loadSpec(name), doc) };
}

/** `deps.api()` builds the SisFlow client lazily: only the commands that talk to SisFlow need a token. */
export async function runKb(args, log = console.log, deps = {}) {
  const [sub, ...rest] = args;
  const cwd = path.resolve(flag(rest, "cwd") || ".");
  const api = () => {
    if (!deps.api) throw new Error("Sem conexão com o SisFlow: rode sisflow-agent login.");
    return deps.api();
  };

  switch (sub) {
    case "profile": {
      const inputs = positionals(rest);
      if (!inputs.length) throw new Error("Uso: sisflow-agent kb profile <arquivos|pastas|globs...> [--json] [--out arquivo]");
      const samples = flag(rest, "samples");
      const p = await profileFiles(inputs, { cwd, format: flag(rest, "format"), ...(samples ? { samples: Math.max(1, Number(samples)) } : {}) });
      const output = rest.includes("--json") ? JSON.stringify(profileToJson(p), null, 2) : renderProfile(p);
      const out = flag(rest, "out");
      if (out) { fs.writeFileSync(out, `${output}\n`); log(`✔ Perfil de ${p.files.length} arquivo(s) salvo em ${out}`); } else log(output);
      if (p.errors.length) process.exitCode = 1;
      return;
    }
    case "validate": {
      const [file] = positionals(rest);
      if (!file) throw new Error("Uso: sisflow-agent kb validate <arquivo> [--spec schema|recipe|template]");
      const { spec, errors } = validateFile(file, flag(rest, "spec"));
      if (errors.length) { log(`✖ ${file} não segue a especificação ${spec}:`); for (const e of errors) log(`  ${e}`); process.exitCode = 1; }
      else log(`✔ ${file} segue a especificação ${spec} (v1).`);
      return;
    }
    case "compare": {
      const [schemaFile, ddlFile] = positionals(rest);
      if (!schemaFile || !ddlFile) throw new Error("Uso: sisflow-agent kb compare <schema.json> <ddl.sql> [--database nome]");
      const report = compareSchema(readDocument(schemaFile), fs.readFileSync(ddlFile, "utf8"), { database: flag(rest, "database") });
      log(rest.includes("--json") ? JSON.stringify(report, null, 2) : renderComparison(report));
      if (!report.ok) process.exitCode = 1;
      return;
    }
    case "init": {
      const ctx = await kbContext(cwd);
      const created = initKb(ctx.repoDir, { name: flag(rest, "name"), action: rest.includes("--action"), copyTemplate: rest.includes("--copy-template") });
      log(created.length ? `✔ Criado:\n${created.map((c) => `  ${c}`).join("\n")}` : "Nada a criar: a KB já está preparada neste repositório.");
      log("Próximos passos: documente com a esteira \"KB · Documentar projeto do zero\" (ou escreva em docs/kb), depois sisflow-agent kb check e kb sync.");
      if (rest.includes("--action")) log("Na Action: crie o segredo SISFLOW_TOKEN e a variável SISFLOW_URL no repositório (Settings → Secrets and variables → Actions).");
      return;
    }
    case "template": {
      const part = flag(rest, "part");
      if (part === "schema-spec" || part === "recipe-spec") { log(specText(part.split("-")[0])); return; }
      const ctx = await kbContext(cwd).catch(() => null);
      const tpl = loadTemplate(ctx?.config.template, ctx?.repoDir);
      log(`# Modelo ${tpl.id} (${tpl.source}) · pasta da KB: ${ctx?.root || "docs/kb"}\n\n${tpl.text}`);
      for (const [file, content] of Object.entries(tpl.examples)) log(`\n# Exemplo ${file}\n\n${content}`);
      return;
    }
    case "check": {
      const ctx = await kbContext(cwd);
      const tpl = loadTemplate(ctx.config.template, ctx.repoDir);
      const files = kbFiles(ctx.kbDir);
      const problems = checkDocs(files, tpl.template);
      if (!files.length) { log(`Nenhum documento em ${ctx.root}/. Rode sisflow-agent kb init.`); process.exitCode = 1; return; }
      if (!problems.length) { log(`✔ ${files.length} documento(s) em ${ctx.root}/ seguem o modelo ${tpl.id}.`); return; }
      log(`✖ ${problems.length} problema(s) em ${files.length} documento(s):`);
      for (const p of problems) log(`  ${p.path}: ${p.problem}`);
      process.exitCode = 1;
      return;
    }
    case "index": {
      const ctx = await kbContext(cwd);
      const tpl = loadTemplate(ctx.config.template, ctx.repoDir);
      const files = kbFiles(ctx.kbDir);
      fs.mkdirSync(ctx.kbDir, { recursive: true });
      fs.writeFileSync(path.join(ctx.kbDir, "INDEX.md"), buildIndex(files, tpl.template));
      log(`✔ ${ctx.root}/INDEX.md com ${files.filter((f) => f.path !== "INDEX.md").length} documento(s).`);
      return;
    }
    case "sync": {
      const client = api();
      const ctx = await kbContext(cwd, client);
      const r = await syncPush(client, ctx);
      log(`✔ ${ctx.root}/ → SisFlow: ${r.created} novo(s), ${r.updated} atualizado(s), ${r.unchanged} igual(is), ${r.deleted} removido(s).`);
      if (r.conflicts.length) log(`⚠ Editados no SisFlow e ainda não trazidos para o Git (mantidos lá; rode kb pull): ${r.conflicts.join(", ")}`);
      if (r.invalid.length) log(`⚠ Caminhos inválidos ignorados: ${r.invalid.join(", ")}`);
      return;
    }
    case "pull": {
      const client = api();
      const ctx = await kbContext(cwd, client);
      const r = await syncPull(client, ctx, { ack: rest.includes("--ack") });
      if (!r.total) { log("Nada pendente: o repositório já tem tudo o que foi editado no SisFlow."); return; }
      log(`✔ ${r.written.length} gravado(s), ${r.removed.length} removido(s) em ${ctx.root}/. Revise e faça commit.`);
      for (const p of [...r.written, ...r.removed]) log(`  ${p}`);
      return;
    }
    case "schema": {
      const [action, file] = positionals(rest);
      if (action !== "push" || !file) throw new Error("Uso: sisflow-agent kb schema push <schema.json>");
      const { errors } = validateFile(file, "schema");
      if (errors.length) throw new Error(`O schema não segue a especificação:\n  ${errors.slice(0, 20).join("\n  ")}`);
      const client = api();
      const ctx = await kbContext(cwd, client);
      const doc = readDocument(file);
      if (ctx.commit && !doc.source.commit) doc.source.commit = ctx.commit;
      for (const r of await client.kbUploadSchema(ctx.projectId, doc)) {
        log(`✔ Banco ${r.databaseName} v${r.version}: ${r.changes}. Documentos: ${r.created} novo(s), ${r.updated} atualizado(s), ${r.unchanged} igual(is).`);
        if (r.skipped.length) log(`  ⚠ Sem marcadores kb:gen (não atualizados): ${r.skipped.join(", ")}`);
      }
      log("Traga os documentos gerados para o repositório com: sisflow-agent kb pull");
      return;
    }
    case "search": {
      const q = positionals(rest).join(" ");
      if (q.length < 2) throw new Error("Uso: sisflow-agent kb search <texto> [--all]");
      const client = api();
      const projectId = rest.includes("--all") ? undefined : (await kbContext(cwd, client)).projectId;
      const hits = await client.kbSearch(q, projectId, Number(flag(rest, "limit") || 20));
      if (!hits.length) { log("Nada encontrado."); return; }
      for (const h of hits) log(`${h.path} — ${h.title}${projectId ? "" : ` [${h.projectName}]`}\n  ${h.snippet || h.summary || ""}`);
      return;
    }
    default:
      log(KB_HELP);
      if (sub && sub !== "help") process.exitCode = 1;
  }
}
