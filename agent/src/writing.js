import fs from "node:fs";
import path from "node:path";
import { runClaude } from "./claude.js";

/**
 * Texts the agent writes for the workflow instead of a fixed template: the commit message, when the project has its
 * own commit convention, and the pull request description, when the step carries instructions for it.
 */

const COMMIT_CONFIG = [".commitlintrc", ".commitlintrc.json", ".commitlintrc.yml", ".commitlintrc.yaml", ".commitlintrc.js", ".commitlintrc.cjs",
  ".commitlintrc.mjs", ".commitlintrc.ts", "commitlint.config.js", "commitlint.config.cjs", "commitlint.config.mjs", "commitlint.config.ts",
  ".gitmessage", ".czrc", ".cz.json", ".cz.toml", "cz.yaml", ".releaserc", ".releaserc.json"];
const DOCS = ["CLAUDE.md", "AGENTS.md", "CONTRIBUTING.md", "docs/CONTRIBUTING.md", ".github/CONTRIBUTING.md", ".github/copilot-instructions.md"];
const MENTIONS = /(commit message|mensage(m|ns) d[eo]s? commits?|padr[aã]o d[eo]s? commits?|conventional commits?|commitlint|commit convention|formato d[eo]s? commits?)/i;

const read = (file) => { try { return fs.readFileSync(file, "utf8"); } catch { return ""; } };

/**
 * Where this repository says how commits must be written: commit tooling config, or a document that talks about commit
 * messages. Empty when the project defines nothing, and the workflow's own template is used.
 */
export function commitConvention(dir) {
  const found = COMMIT_CONFIG.filter((f) => fs.existsSync(path.join(dir, f)));
  try {
    const pkg = JSON.parse(read(path.join(dir, "package.json")) || "{}");
    if (pkg.commitlint || pkg.config?.commitizen) found.push("package.json");
  } catch { /* not a node project */ }
  const docs = [...DOCS];
  try {
    for (const f of fs.readdirSync(path.join(dir, ".claude", "rules"))) if (f.endsWith(".md")) docs.push(`.claude/rules/${f}`);
  } catch { /* no rules folder */ }
  for (const doc of docs) if (MENTIONS.test(read(path.join(dir, doc)).slice(0, 200_000))) found.push(doc);
  return [...new Set(found)];
}

/** PR template of the repository, if it has one. */
export function pullRequestTemplate(dir) {
  return [".github/pull_request_template.md", ".github/PULL_REQUEST_TEMPLATE.md", "docs/pull_request_template.md", "pull_request_template.md",
    ".azuredevops/pull_request_template.md"].find((f) => fs.existsSync(path.join(dir, f))) || null;
}

/** The text of an answer, without a wrapping code fence or surrounding quotes. */
export function cleanText(answer) {
  let text = String(answer || "").trim();
  const fence = text.match(/^```[a-zA-Z]*\n([\s\S]*?)\n```$/);
  if (fence) text = fence[1].trim();
  return text;
}

/**
 * Asks Claude, in the run's session (it knows what it changed), for one piece of text. Read-only: it may look at the
 * repository and at git, never edit or commit. Returns "" when it cannot answer; the caller falls back to its template.
 */
export async function askForText(ctx, prompt) {
  const { config, workflow, step, state, ws, mcpFile, emit, signal } = ctx;
  const res = await runClaude(config, {
    cwd: ws.dir, prompt, sessionId: state.sessionId || undefined, mcpConfig: mcpFile, model: step.model || workflow.model,
    permissionMode: "dontAsk", allowedTools: "Read,Glob,Grep,Bash(git diff:*),Bash(git status:*),Bash(git log:*),Bash(git show:*)",
    sisflowMcp: workflow.sisflowMcp !== false, maxTurns: 15, timeoutMinutes: 10, signal, onEvent: emit,
  });
  if (res.sessionId) state.sessionId = res.sessionId;
  return res.isError ? "" : cleanText(res.result);
}

export function commitPrompt({ sources, key, title, azureId, fallback, extra }) {
  return [
    "Escreva a mensagem do commit das alterações deste card (já estão no stage; veja com `git diff --cached` se precisar).",
    `Este projeto define o próprio padrão de commit. Siga exatamente o que ele pede, lendo: ${sources.join(", ")}.`,
    "O padrão do projeto vale sobre qualquer outro formato; na dúvida, siga o estilo dos últimos commits (`git log -15 --format=%s`).",
    `- Card: ${key} — ${title}`,
    azureId ? `- Work item do Azure DevOps: inclua a referência AB#${azureId} onde o padrão do projeto pedir; se ele não disser, no rodapé.` : "",
    fallback ? `- Sem regra do projeto para algum ponto, este é o formato de referência do workflow: ${fallback}` : "",
    extra ? `- Instruções de quem configurou o workflow: ${extra}` : "",
    "Não rode git commit nem altere arquivos. Responda SOMENTE com a mensagem do commit, sem explicações e sem bloco de código.",
  ].filter(Boolean).join("\n");
}

export function prDescriptionPrompt({ instructions, template, key, title, base }) {
  return [
    "Escreva a descrição do pull request deste card, em markdown.",
    `- Card: ${key} — ${title}`,
    `- Compare com a branch de destino para descrever o que realmente mudou: \`git diff origin/${base}...HEAD --stat\`.`,
    template ? `- O repositório tem um template de PR em ${template}: use a estrutura dele.` : "",
    "Instruções de quem configurou o workflow para esta descrição:",
    instructions,
    "Não altere arquivos nem rode comandos que mudem o repositório. Responda SOMENTE com a descrição, sem bloco de código em volta.",
  ].filter(Boolean).join("\n");
}
