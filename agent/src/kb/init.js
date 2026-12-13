import fs from "node:fs";
import path from "node:path";
import { stringify } from "yaml";
import { DEFAULT_TEMPLATE, KB_CONFIG, readKbConfig } from "./project.js";
import { loadTemplate } from "./template.js";

/** A new document of a template type: frontmatter, title and every section with its guidance as a placeholder. */
export function skeleton(docType, { id, title, extra = {} }) {
  const meta = { type: docType.type, ...(id ? { id } : {}), ...(docType.frontmatter?.title ? { title } : {}), ...extra };
  const lines = ["---", stringify(meta).trim(), "---", `# ${title}`, ""];
  for (const s of docType.sections || []) {
    lines.push(`## ${s.heading}`, "");
    if (s.audience === "technical") lines.push("<!-- kb:audience technical -->", "");
    lines.push(`_${s.guidance || "A preencher."}_`, "");
  }
  return lines.join("\n");
}

/**
 * Prepares a repository for the knowledge base: .sisflow/kb.yml, the KB folder with an overview and a glossary,
 * optionally a copy of the template to customize and the GitHub Action that keeps SisFlow in sync.
 * Never overwrites an existing file. Returns the list of created files (relative to the repository).
 */
export function initKb(repoDir, { name, template = "sisflow/padrao@1", root, action = false, copyTemplate = false } = {}) {
  const created = [];
  const write = (rel, content) => {
    const abs = path.join(repoDir, rel);
    if (fs.existsSync(abs)) return;
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
    created.push(rel);
  };
  const cfgExists = fs.existsSync(path.join(repoDir, KB_CONFIG));
  if (!cfgExists) {
    write(KB_CONFIG, kbConfigText(template, root));
  }
  const cfg = readKbConfig(repoDir);
  const tpl = loadTemplate(cfg.template, repoDir);
  const types = new Map(tpl.template.docTypes.map((t) => [t.type, t]));
  const title = name || path.basename(repoDir);
  if (types.has("overview")) write(path.posix.join(cfg.root, "README.md"), skeleton(types.get("overview"), { title }));
  if (types.has("glossary")) write(path.posix.join(cfg.root, "glossary.md"), skeleton(types.get("glossary"), { title: "Glossário" }));

  if (copyTemplate) {
    for (const file of ["template.yml", ...Object.keys(tpl.examples)]) {
      write(path.posix.join(".sisflow/kb/template", file), fs.readFileSync(path.join(tpl.dir, file), "utf8"));
    }
  }
  if (action) {
    write(".github/workflows/sisflow-kb.yml", githubWorkflow(cfg.root));
    write(".sisflow/kb/sync.mjs", SYNC_SCRIPT);
  }
  return created;
}

export function githubWorkflow(root) {
  return `# SisFlow · base de conhecimento
# - push na main: espelha ${root}/ no SisFlow (busca, editor, páginas públicas). Sem IA.
# - pull request (opcional, liga com a variável SISFLOW_KB_AI=true): a IA atualiza a documentação afetada pelo PR.
# Segredos: SISFLOW_TOKEN (token sfa_ da Esteira de IA → Tokens) e, para a IA, ANTHROPIC_API_KEY.
# SISFLOW_URL: endereço do SisFlow, como variável ou segredo.
name: SisFlow KB

on:
  push:
    branches: [main, master]
    paths: ["${root}/**", ".sisflow/**"]
  pull_request:
    types: [opened, synchronize, reopened]

jobs:
  publish:
    if: github.event_name == 'push'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - name: Espelhar a documentação no SisFlow
        run: node .sisflow/kb/sync.mjs
        env:
          SISFLOW_URL: \${{ vars.SISFLOW_URL || secrets.SISFLOW_URL }}
          SISFLOW_TOKEN: \${{ secrets.SISFLOW_TOKEN }}

  update:
    # Só PRs do próprio repositório: PR de fork não recebe segredos nem escreve na branch.
    if: github.event_name == 'pull_request' && vars.SISFLOW_KB_AI == 'true' && github.event.pull_request.head.repo.full_name == github.repository && github.actor != 'github-actions[bot]'
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
      id-token: write
    steps:
      - uses: actions/checkout@v4
        with:
          ref: \${{ github.event.pull_request.head.ref }}
          fetch-depth: 0
      - name: Atualizar a documentação afetada pelo PR
        uses: anthropics/claude-code-action@v1
        with:
          anthropic_api_key: \${{ secrets.ANTHROPIC_API_KEY }}
          prompt: |
            Atualize a base de conhecimento em ${root}/ para refletir este pull request.
            O padrão de escrita está em .sisflow/kb/template/ (ou no modelo citado em .sisflow/kb.yml).
            1. Veja o que mudou: git diff origin/\${{ github.base_ref }}...HEAD
            2. Ache os documentos afetados (módulos cujo "covers" em .sisflow/kb.yml casa com os arquivos, fluxos que citam esses arquivos, tabelas).
            3. Atualize só esses documentos, mantendo o que pessoas escreveram; acrescente uma linha no Histórico do módulo.
            4. Comece pelo negócio, código só como referência (arquivo:linha), não invente; dúvidas em "Perguntas em aberto".
            Se nada da documentação precisa mudar, não altere arquivos.
          claude_args: --allowedTools "Read,Edit,Write,Glob,Grep,Bash(git diff:*),Bash(git log:*)"
      - name: Commit da documentação
        run: |
          if [ -n "$(git status --porcelain -- ${root})" ]; then
            git config user.name "github-actions[bot]"
            git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
            git add ${root}
            git commit -m "docs(kb): atualiza documentação [skip kb]"
            git push
          fi
`;
}

/** Self-contained (no dependencies) sync used by the GitHub Action: mirrors the KB folder into SisFlow. */
export const SYNC_SCRIPT = `// Gerado por sisflow-agent kb init --action. Espelha a pasta da KB no SisFlow (sem dependências).
import fs from "node:fs";
import path from "node:path";

const base = (process.env.SISFLOW_URL || "").replace(/\\/+$/, "");
const url = /\\/api$/.test(base) ? base : \`\${base}/api\`;
const token = process.env.SISFLOW_TOKEN;
if (!base || !token) { console.error("Defina SISFLOW_URL (variável ou segredo) e SISFLOW_TOKEN (segredo) em Settings → Secrets and variables → Actions."); process.exit(1); }
const cfgText = fs.existsSync(".sisflow/kb.yml") ? fs.readFileSync(".sisflow/kb.yml", "utf8") : "";
const root = (/^root:\\s*["']?([^"'\\n#]+)/m.exec(cfgText)?.[1] || "docs/kb").trim().replace(/\\/+$/, "");
const projectId = /^projectId:\\s*["']?([0-9a-f-]{36})/m.exec(cfgText)?.[1];
const host = new URL(process.env.GITHUB_SERVER_URL || "https://github.com").host.toLowerCase();
const slug = \`\${host}/\${process.env.GITHUB_REPOSITORY}\`.toLowerCase();

async function call(method, p, body) {
  const res = await fetch(\`\${url}/agent/v1/kb\${p}\`, {
    method, headers: { Authorization: \`Bearer \${token}\`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(\`\${method} \${p}: \${res.status} \${text.slice(0, 500)}\`);
  return text ? JSON.parse(text) : null;
}

const files = [];
const walk = (dir) => {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".")) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs);
    else if (e.name.toLowerCase().endsWith(".md")) files.push({ path: path.relative(root, abs).split(path.sep).join("/"), content: fs.readFileSync(abs, "utf8") });
  }
};
walk(root);
const id = projectId || (await call("GET", \`/resolve?repo=\${encodeURIComponent(slug)}\`)).projectId;
const r = await call("POST", \`/projects/\${id}/sync\`, { commit: process.env.GITHUB_SHA, files, full: true });
console.log(\`SisFlow KB: \${r.created} novo(s), \${r.updated} atualizado(s), \${r.unchanged} igual(is), \${r.deleted} removido(s).\`);
if (r.conflicts.length) console.log(\`::warning::Editados no SisFlow e ainda não exportados (mantidos lá): \${r.conflicts.join(", ")}\`);
if (r.invalid.length) console.log(\`::warning::Caminhos inválidos ignorados: \${r.invalid.join(", ")}\`);
`;

/** The .sisflow/kb.yml written by kb init: also the format shown to the agent (sisflow_kb_template part=config). */
export function kbConfigText(template = DEFAULT_TEMPLATE, root = "docs/kb") {
  return `# Base de conhecimento do projeto (SisFlow). Lido pelo sisflow-agent, pelas esteiras e pela Action.
template: ${template}
root: ${root || "docs/kb"}
# projectId: <uuid>   # opcional: o projeto no SisFlow (padrão: o projeto ligado ao repositório)

# Módulos: área do sistema → globs do código. Liga um PR aos documentos que ele afeta.
modules: {}
#  faturamento:
#    covers: ["src/**/faturamento/**", "src/**/billing/**"]

# Fontes do schema do banco (uma ou várias por banco). Veja docs/kb/SPEC.md no SisFlow.
databases: {}
#  principal:
#    engine: postgres
#    sources:
#      - { type: migrations, tool: flyway, path: src/main/resources/db/migration }
#      - { type: custom, adapter: .sisflow/kb/adapters/meu-formato, input: "estrutura/**/*.xml" }
`;
}
