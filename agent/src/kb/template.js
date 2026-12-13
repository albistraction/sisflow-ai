import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

const BUILTIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../kb/templates");
const SPEC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../kb/spec");

/**
 * Loads a documentation template: the repository's own (.sisflow/kb/template/template.yml) when it has one,
 * otherwise a built-in one by id (sisflow/padrao@1 → kb/templates/sisflow-padrao).
 * Returns { id, dir, source, text, template, examples: { relPath: content } }.
 */
export function loadTemplate(id = "sisflow/padrao@1", repoDir) {
  let dir = repoDir ? path.join(repoDir, ".sisflow", "kb", "template") : null;
  let source = "repositório";
  if (!dir || !fs.existsSync(path.join(dir, "template.yml"))) {
    const [owner, rest = ""] = String(id).split("/");
    const name = rest.split("@")[0];
    dir = path.join(BUILTIN, `${owner}-${name}`);
    source = "embutido";
    if (!fs.existsSync(path.join(dir, "template.yml"))) throw new Error(`Modelo "${id}" não encontrado (embutidos: ${fs.readdirSync(BUILTIN).join(", ")}).`);
  }
  const text = fs.readFileSync(path.join(dir, "template.yml"), "utf8");
  const template = parseYaml(text);
  const examples = {};
  for (const t of template.docTypes || []) {
    if (!t.example) continue;
    const file = path.resolve(dir, t.example);
    if (file.startsWith(dir) && fs.existsSync(file)) examples[t.example] = fs.readFileSync(file, "utf8");
  }
  return { id: `${template.id}@${template.version}`, dir, source, text, template, examples };
}

export function specText(name) {
  return fs.readFileSync(path.join(SPEC, `${name}.v1.json`), "utf8");
}
