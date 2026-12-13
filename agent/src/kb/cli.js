import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { profileFiles, renderProfile, profileToJson } from "./profile.js";
import { validate, loadSpec } from "./json-schema.js";

export const KB_HELP = `sisflow-agent kb — base de conhecimento

  kb profile <arquivos|pastas|globs...> [--json] [--out arquivo] [--samples N] [--format xml|json|yaml]
      Perfil estrutural de arquivos num formato desconhecido (ex.: o XML que gera o banco): elementos,
      atributos, contagens, tipos de valor, exemplos e possíveis referências. Lê em streaming.
  kb validate <arquivo.json|.yml> [--spec schema|recipe|template]
      Confere um schema canônico, uma receita de fonte ou um modelo de documentação contra a especificação.`;

const VALUE_FLAGS = new Set(["--out", "--samples", "--format", "--spec", "--cwd"]);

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
  const src = fs.readFileSync(file, "utf8").replace(/^﻿/, "");
  return /\.ya?ml$/i.test(file) ? parseYaml(src) : JSON.parse(src);
}

/** Validates a KB document; the spec comes from --spec or from its specVersion. */
export function validateFile(file, spec) {
  const doc = readDocument(file);
  const name = spec || SPEC_BY_VERSION[doc?.specVersion];
  if (!name) throw new Error(`Não sei qual especificação usar: informe --spec (specVersion "${doc?.specVersion ?? "ausente"}").`);
  return { spec: name, errors: validate(loadSpec(name), doc) };
}

export async function runKb(args, log = console.log) {
  const [sub, ...rest] = args;
  if (sub === "profile") {
    const inputs = positionals(rest);
    if (!inputs.length) throw new Error("Uso: sisflow-agent kb profile <arquivos|pastas|globs...> [--json] [--out arquivo]");
    const samples = flag(rest, "samples");
    const p = await profileFiles(inputs, { cwd: path.resolve(flag(rest, "cwd") || "."), format: flag(rest, "format"), ...(samples ? { samples: Math.max(1, Number(samples)) } : {}) });
    const output = rest.includes("--json") ? JSON.stringify(profileToJson(p), null, 2) : renderProfile(p);
    const out = flag(rest, "out");
    if (out) { fs.writeFileSync(out, `${output}\n`); log(`✔ Perfil de ${p.files.length} arquivo(s) salvo em ${out}`); } else log(output);
    if (p.errors.length) process.exitCode = 1;
    return;
  }
  if (sub === "validate") {
    const [file] = positionals(rest);
    if (!file) throw new Error("Uso: sisflow-agent kb validate <arquivo> [--spec schema|recipe|template]");
    const { spec, errors } = validateFile(file, flag(rest, "spec"));
    if (errors.length) { log(`✖ ${file} não segue a especificação ${spec}:`); for (const e of errors) log(`  ${e}`); process.exitCode = 1; }
    else log(`✔ ${file} segue a especificação ${spec} (v1).`);
    return;
  }
  log(KB_HELP);
  if (sub && sub !== "help") process.exitCode = 1;
}
