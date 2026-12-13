import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import path from "node:path";
import { createClient, sleep } from "./api.js";
import { assertInside } from "./kb/files.js";

/** Where documentation work may look: this repository and SisFlow, never other projects on the machine. */
const KB_SCOPE = "Escopo: trabalhe só com ESTE repositório e com as ferramentas sisflow_kb_*. Não leia outros projetos, pastas ou repositórios da máquina (podem ser de outros clientes); o formato de qualquer arquivo da KB vem deste modelo.";

const text = (value) => ({ content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }] });
const PERMISSION_MODES = ["acceptEdits", "auto", "plan", "manual", "dontAsk", "bypassPermissions"];
const DEFAULT_ALLOWED_TOOLS = "Read,Edit,Write,Glob,Grep,Bash,TodoWrite,WebFetch"; // same as the built-in templates
const fail = (e) => ({ isError: true, content: [{ type: "text", text: `Erro SisFlow: ${e.message}` }] });

/**
 * MCP server (stdio). Two uses:
 *  - inside a run (SISFLOW_RUN_ID set by the runner): the agent reads the task and reports progress/comments;
 *  - in any Claude Code session: list the queue, see ADO work items and "play" cards from the terminal.
 */
export async function startMcp(config) {
  const api = createClient(config);
  const envRun = process.env.SISFLOW_RUN_ID || "";
  const server = new McpServer({ name: "sisflow", version: "0.1.0" });
  const runId = (id) => {
    const value = id || envRun;
    if (!value) throw new Error("Informe runId (fora de um run do runner não há run atual).");
    return value;
  };
  const tool = (name, description, inputSchema, handler) =>
    server.registerTool(name, { description, inputSchema }, async (args) => {
      try { return await handler(args || {}); } catch (e) { return fail(e); }
    });

  tool("sisflow_get_task", "Contexto completo do card em execução (descrição, critérios de aceite, branch, workflow).",
    { runId: z.string().uuid().optional() },
    async ({ runId: id }) => {
      const run = await api.run(runId(id));
      return text({ key: run.itemKey, title: run.title, status: run.status, branch: run.branchName, baseBranch: run.baseBranch,
        repository: run.repository, steps: run.stepNames, currentStep: run.currentStep, context: run.taskContext,
        extraInstructions: run.extraInstructions, link: run.sourceUrl });
    });

  tool("sisflow_get_work_item", "Lê outro card por inteiro: o pai, um filho, um item relacionado ou qualquer card citado. Informe a referência: AB#123 (Azure DevOps), SF-45 (SisFlow) ou só o número. Devolve campos, relacionados, anexos e a discussão.",
    { ref: z.string().min(1).max(60), runId: z.string().uuid().optional() },
    async ({ ref, runId: id }) => text((await api.workItem(runId(id), ref)).context));

  tool("sisflow_log", "Registra uma mensagem de progresso visível em tempo real no SisFlow.",
    { message: z.string().min(1).max(8000), level: z.enum(["INFO", "WARN", "ERROR"]).optional(), runId: z.string().uuid().optional() },
    async ({ message, level, runId: id }) => {
      await api.events(runId(id), [{ level: level || "INFO", kind: "AGENT_LOG", message }]);
      return text("ok");
    });

  tool("sisflow_comment", "Publica um comentário (markdown) no card de origem (Azure DevOps ou SisFlow).",
    { markdown: z.string().min(1).max(8000), runId: z.string().uuid().optional() },
    async ({ markdown, runId: id }) => { await api.comment(runId(id), markdown); return text("Comentário publicado."); });

  tool("sisflow_ask", "Faz uma pergunta a quem iniciou o run e ESPERA a resposta, que a pessoa dá pelo SisFlow. Use só para dúvidas que bloqueiam ou mudam a implementação (requisito ambíguo, decisão de produto). Faça uma pergunta objetiva por vez, com as opções quando houver.",
    { question: z.string().min(1).max(4000), waitMinutes: z.number().int().min(1).max(60).optional(), runId: z.string().uuid().optional() },
    async ({ question, waitMinutes, runId: id }) => {
      const run = runId(id);
      const asked = await api.ask(run, question);
      const minutes = waitMinutes || Number(process.env.SISFLOW_ASK_WAIT_MINUTES) || 30;
      const pollMs = Number(process.env.SISFLOW_ASK_POLL_MS) || 4000;
      const deadline = Date.now() + minutes * 60_000;
      while (Date.now() < deadline) {
        await sleep(pollMs);
        const current = await api.question(run, asked.id).catch(() => null); // a transient failure must not lose the wait
        if (current?.answered) return text(`Resposta de quem iniciou o run:\n\n${current.answer}`);
      }
      return text(`Ninguém respondeu em ${minutes} min. Siga com a hipótese mais segura e reversível, registre a suposição com sisflow_log e cite-a no resumo final.`);
    });

  tool("sisflow_set_state", "Move o card de origem. Aceita um estado literal ou {active}, {review}, {done}.",
    { state: z.string().min(1).max(80), runId: z.string().uuid().optional() },
    async ({ state, runId: id }) => text(await api.state(runId(id), state)));

  tool("sisflow_list_runners", "Lista as suas máquinas (runners) na sua ordem de preferência: a primeira é a padrão. Mostra se está ligada e quantos runs roda / pode rodar ao mesmo tempo.", {},
    async () => {
      const machines = await api.runners();
      if (!machines.length) return text("Nenhuma máquina registrada. Rode sisflow-agent monitor numa máquina.");
      return text(machines.map((m, i) => `${i + 1}. ${m.name}${m.default ? " (padrão)" : ""}${m.shared ? " · compartilhada" : ""} · ${m.online ? "ligada" : "desligada"} · ${m.busyRuns}/${m.maxRuns} runs`).join("\n"));
    });

  tool("sisflow_list_runs", "Lista os runs recentes da esteira iniciados por você.",
    { limit: z.number().int().min(1).max(50).optional() },
    async ({ limit }) => {
      const runs = await api.myRuns(limit || 15);
      return text(runs.map((r) => `${r.status.padEnd(16)} ${r.itemKey} · ${r.title} · ${r.workflowName}${r.pullRequestUrl ? ` · ${r.pullRequestUrl}` : ""} (id ${r.id})`).join("\n") || "Nenhum run.");
    });

  tool("sisflow_list_workflows", "Lista os workflows configurados (o padrão é usado quando nenhum é informado).", {},
    async () => text(await api.workflows()));

  tool("sisflow_get_workflow", "Lê um workflow por inteiro: passos (com prompts), prompt de sistema, ferramentas, modelo e opções. Use antes de editar.",
    { workflowId: z.string().uuid() },
    async ({ workflowId }) => text(await api.workflow(workflowId)));

  // Changing workflows is for a person's own Claude Code session. Inside a run the agent reads untrusted card text,
  // so it must not be able to rewrite the steps (shell commands, permission modes) of the pipeline it runs in.
  if (!envRun) {
    const step = z.object({
      type: z.enum(["AGENT", "SHELL", "GIT_COMMIT", "GIT_PUSH", "OPEN_PR", "SET_STATE", "COMMENT", "APPROVAL", "PR_CHECKS", "FOLDER_ACCESS"]),
      name: z.string().min(1).max(120),
      prompt: z.string().max(20000).optional().describe("AGENT (obrigatório): o que o Claude Code faz neste passo."),
      command: z.string().max(2000).optional().describe("SHELL (obrigatório): comando rodado no worktree; o runner precisa ter allowShell ligado."),
      message: z.string().max(8000).optional().describe("GIT_COMMIT: mensagem do commit. OPEN_PR: descrição do PR. COMMENT (obrigatório): texto do comentário. APPROVAL: aviso a quem aprova."),
      state: z.string().max(80).optional().describe("SET_STATE (obrigatório): estado literal ou {active}, {review}, {done}."),
      draft: z.boolean().optional().describe("OPEN_PR: abre o PR em draft."),
      targetBranch: z.string().max(255).optional().describe("OPEN_PR: branch de destino (padrão: a branch base do run)."),
      permissionMode: z.enum(PERMISSION_MODES).optional().describe("AGENT: sobrepõe o modo do workflow neste passo (ex.: plan)."),
      model: z.string().max(80).optional().describe("AGENT: sobrepõe o modelo do workflow neste passo."),
      maxTurns: z.number().int().min(1).max(500).optional(),
      newSession: z.boolean().optional().describe("AGENT: começa em uma sessão nova do Claude, sem a conversa dos passos anteriores (recebe o contexto do card de novo). Sem isso, os passos AGENT continuam a mesma sessão."),
      folder: z.enum(["DOCUMENTS", "DOWNLOADS", "DESKTOP", "PICTURES", "VIDEOS", "MUSIC", "HOME", "REPO"]).optional().describe("FOLDER_ACCESS (obrigatório): pasta especial do usuário na máquina do runner, ou REPO: outro repositório mapeado no runner (informe-o em subfolder: slug, dono/nome ou nome)."),
      subfolder: z.string().max(255).optional().describe("FOLDER_ACCESS: subpasta dentro da pasta especial (opcional), ex.: notas/xml."),
      continueOnError: z.boolean().optional().describe("O run segue mesmo se este passo falhar."),
      timeoutMinutes: z.number().int().min(1).max(600).optional(),
    });
    const fields = {
      description: z.string().max(1000).optional(),
      systemPrompt: z.string().max(20000).optional().describe("Instruções que valem para todos os passos AGENT."),
      allowedTools: z.string().max(2000).optional().describe(`Ferramentas que o agente usa sem pedir permissão, separadas por vírgula. Padrão ao criar: ${DEFAULT_ALLOWED_TOOLS}.`),
      model: z.string().max(80).optional(),
      permissionMode: z.enum(PERMISSION_MODES).optional().describe("Padrão: acceptEdits."),
      branchPattern: z.string().max(255).optional().describe("Padrão: ai/{key}-{slug}."),
      keyPattern: z.string().max(40).optional().describe("Chave do card, com {id} ou {code} (e {project}). Ex.: AB#{id}."),
      githubMcp: z.boolean().optional().describe("Liga o MCP do GitHub com o token salvo no SisFlow."),
      sisflowMcp: z.boolean().optional().describe("MCP do SisFlow dentro do run (ligado por padrão)."),
      useWorktree: z.boolean().optional().describe("Ligado (padrão): o run trabalha numa branch do repositório. Desligado: só uma pasta vazia, sem repositório nem branch (fluxos só de teste); não aceita GIT_COMMIT, GIT_PUSH, OPEN_PR nem PR_CHECKS."),
      mcpServers: z.record(z.string(), z.record(z.string(), z.any())).optional().describe("Outros servidores MCP, no formato do Claude Code: { nome: { command, args, env } }."),
    };
    const stepsHelp = "Passos, em ordem (até 30). Tipos: AGENT (Claude Code com prompt), SHELL, GIT_COMMIT, GIT_PUSH, OPEN_PR, SET_STATE, COMMENT, "
      + "APPROVAL (pausa até alguém aprovar no app), PR_CHECKS (acompanha o pipeline do PR), "
      + "FOLDER_ACCESS (libera para os passos AGENT seguintes uma pasta especial do usuário, como Documentos ou Downloads, ou uma subpasta dela). "
      + "Textos aceitam {key} {title} {branch} {baseBranch} {repository} {prUrl} {summary} {workItemId}.";
    const saved = (verb, w) => text(`Workflow ${verb}: "${w.name}" · ${w.steps.length} passos · ${w.steps.map((s) => s.name).join(" → ")} (id ${w.id}).`);

    tool("sisflow_create_workflow", "Cria um workflow da esteira de IA (exige perfil de moderador ou acima). Veja um existente com sisflow_get_workflow para usar de base.",
      { name: z.string().min(1).max(120), steps: z.array(step).min(1).max(30).describe(stepsHelp), ...fields },
      async (args) => saved("criado", await api.createWorkflow({ allowedTools: DEFAULT_ALLOWED_TOOLS, ...args })));

    tool("sisflow_update_workflow", "Altera um workflow existente (exige perfil de moderador ou acima). Só os campos informados mudam; steps, quando informado, substitui a lista inteira. Runs em andamento não são afetados.",
      { workflowId: z.string().uuid(), name: z.string().min(1).max(120).optional(), steps: z.array(step).min(1).max(30).optional().describe(stepsHelp), ...fields },
      async ({ workflowId, ...changes }) => {
        const { id, isDefault, updatedAt, ...current } = await api.workflow(workflowId);
        return saved("atualizado", await api.updateWorkflow(workflowId, { ...current, ...changes }));
      });
  }

  tool("sisflow_kb_profile", "Perfil estrutural de arquivos num formato desconhecido (XML, JSON, YAML), lido em streaming: árvore de elementos/chaves com contagens, presença, tipos de valor, exemplos, [arquivo:linha] da primeira ocorrência e possíveis referências entre campos (Ref@ent → Ent@id). Use para entender um formato próprio (ex.: o XML que gera o banco) sem ler os arquivos inteiros; depois leia só os trechos que o perfil apontar.",
    {
      paths: z.array(z.string().min(1).max(1000)).min(1).max(50).describe("Arquivos, pastas ou globs (estrutura/**/*.xml), relativos a cwd."),
      cwd: z.string().max(1000).optional().describe("Pasta base (padrão: a pasta de trabalho). Dentro de um run, os arquivos precisam estar nela."),
      samples: z.number().int().min(1).max(20).optional().describe("Exemplos por campo (padrão 5)."),
      format: z.enum(["xml", "json", "yaml"]).optional().describe("Força o formato (padrão: pela extensão/conteúdo)."),
    },
    async ({ paths, cwd, samples, format }) => {
      const { profileFiles, renderProfile } = await import("./kb/profile.js");
      const base = path.resolve(process.cwd(), cwd || ".");
      // Inside a run the agent reads untrusted card text: keep it to its workspace, so this tool cannot read
      // what Claude Code's own permissions would not let it (keys, other projects).
      const root = envRun ? process.cwd() : undefined;
      if (root) assertInside(root, base);
      return text(renderProfile(await profileFiles(paths, { cwd: base, root, format, ...(samples ? { samples } : {}) })));
    });

  // ── Knowledge base of the project in the working folder (the run's worktree, or the session's repository) ──
  const kb = async () => (await import("./kb/project.js")).kbContext(process.cwd(), api);

  tool("sisflow_kb_template", "Modelo de documentação do projeto (tipos de documento, onde ficam, frontmatter, seções e regras) com os exemplos, e a pasta da KB no repositório. Leia antes de escrever documentação. part=schema-spec ou recipe-spec devolve a especificação do schema canônico do banco ou da receita de fonte.",
    { part: z.enum(["template", "schema-spec", "recipe-spec", "config"]).optional() },
    async ({ part }) => {
      const { loadTemplate, specText } = await import("./kb/template.js");
      const { kbConfigText } = await import("./kb/init.js");
      if (part === "config") return text(`Formato de .sisflow/kb.yml (preencha modules e databases com o que achar NESTE repositório):\n\n${kbConfigText()}\n${KB_SCOPE}`);
      if (part === "schema-spec" || part === "recipe-spec") return text(specText(part.split("-")[0]));
      const { kbContext } = await import("./kb/project.js");
      const ctx = await kbContext(process.cwd()).catch(() => null);
      const tpl = loadTemplate(ctx?.config.template, ctx?.repoDir);
      const examples = Object.entries(tpl.examples).map(([f, c]) => `\n## Exemplo: ${f}\n\n${c}`).join("\n");
      return text(`Pasta da KB: ${ctx?.root || "docs/kb"} (no repositório)\nModelo: ${tpl.id} (${tpl.source})\n${KB_SCOPE}\n\n${tpl.text}\n${examples}\n\n## Formato de .sisflow/kb.yml\n\n\`\`\`yaml\n${kbConfigText(ctx?.config.template, ctx?.root)}\`\`\``);
    });

  tool("sisflow_kb_search", "Busca na base de conhecimento do projeto (título, caminho e conteúdo). all=true busca em todos os projetos que o token alcança. Use para achar documentação existente antes de escrever ou para entender uma parte do sistema.",
    { query: z.string().min(2).max(200), all: z.boolean().optional(), limit: z.number().int().min(1).max(50).optional() },
    async ({ query, all, limit }) => {
      const projectId = all ? undefined : (await kb()).projectId;
      const hits = await api.kbSearch(query, projectId, limit || 15);
      return text(hits.map((h) => `${h.path} — ${h.title}${all ? ` [${h.projectName}]` : ""}\n  ${h.snippet || h.summary || ""}`).join("\n") || "Nada encontrado.");
    });

  tool("sisflow_kb_read", "Lê um documento da base de conhecimento no SisFlow pelo caminho (ex.: flows/emissao-nota-fiscal.md). Inclui o que foi editado no app e ainda não está no Git.",
    { path: z.string().min(1).max(300) },
    async ({ path: p }) => { const d = await api.kbDocument((await kb()).projectId, p); return text(`${d.path} · v${d.version} · ${d.source}${d.pendingExport ? " · ainda não está no Git" : ""}\n\n${d.content}`); });

  tool("sisflow_kb_write", "Grava um documento direto no SisFlow (fica pendente de ir para o Git). Prefira escrever o arquivo na pasta da KB do repositório; use esta ferramenta quando o projeto não tem repositório ou para notas fora da branch. baseVersion evita sobrescrever a edição de outra pessoa.",
    { path: z.string().min(1).max(300), content: z.string().min(1).max(400_000), baseVersion: z.number().int().min(1).optional() },
    async ({ path: p, content, baseVersion }) => { const d = await api.kbWrite((await kb()).projectId, { path: p, content, baseVersion }); return text(`Gravado ${d.path} (v${d.version}).`); });

  tool("sisflow_kb_upload_schema", "Envia um schema canônico (sisflow.kb.schema/1, arquivo JSON no repositório) ao SisFlow, que gera os documentos do banco: tabela por tabela, diagrama ER por módulo e índice. Depois use sisflow_kb_pull para trazer esses documentos ao repositório.",
    { file: z.string().min(1).max(1000) },
    async ({ file }) => {
      const { validateFile, readDocument } = await import("./kb/cli.js");
      const abs = path.resolve(process.cwd(), file);
      if (envRun) assertInside(process.cwd(), abs);
      const { errors } = validateFile(abs, "schema");
      if (errors.length) throw new Error(`O schema não segue a especificação:\n${errors.slice(0, 30).join("\n")}`);
      const ctx = await kb();
      const doc = readDocument(abs);
      if (ctx.commit && !doc.source.commit) doc.source.commit = ctx.commit;
      const results = await api.kbUploadSchema(ctx.projectId, doc);
      return text(results.map((r) => `Banco ${r.databaseName} v${r.version}: ${r.changes}. Documentos ${r.created} novo(s), ${r.updated} atualizado(s), ${r.unchanged} igual(is).`
        + (r.added.length ? `\nNovas: ${r.added.join(", ")}` : "") + (r.removed.length ? `\nRemovidas: ${r.removed.join(", ")}` : "")
        + (r.changed.length ? `\nAlteradas: ${r.changed.join(", ")}` : "") + (r.skipped.length ? `\nNão atualizadas (sem marcadores kb:gen): ${r.skipped.join(", ")}` : "")).join("\n\n"));
    });

  tool("sisflow_kb_pull", "Traz para a pasta da KB no repositório os documentos editados no SisFlow ou gerados do schema que o Git ainda não tem. Os arquivos entram no próximo commit.",
    {},
    async () => {
      const { syncPull } = await import("./kb/sync.js");
      const ctx = await kb();
      const r = await syncPull(api, ctx, { ack: false });
      return text(r.total ? `${r.written.length} gravado(s), ${r.removed.length} removido(s) em ${ctx.root}/:\n${[...r.written, ...r.removed].join("\n")}` : "Nada pendente.");
    });

  tool("sisflow_kb_check", "Confere os documentos da KB do repositório contra o modelo: tipo e frontmatter obrigatório, seções obrigatórias e links quebrados. Rode antes de terminar e corrija o que aparecer.",
    {},
    async () => {
      const { kbContext, kbFiles } = await import("./kb/project.js");
      const { loadTemplate } = await import("./kb/template.js");
      const { checkDocs } = await import("./kb/docs.js");
      const ctx = await kbContext(process.cwd());
      const files = kbFiles(ctx.kbDir);
      const problems = checkDocs(files, loadTemplate(ctx.config.template, ctx.repoDir).template);
      return text(problems.length ? `${problems.length} problema(s) em ${files.length} documento(s):\n${problems.map((p) => `${p.path}: ${p.problem}`).join("\n")}` : `OK: ${files.length} documento(s) seguem o modelo.`);
    });

  tool("sisflow_kb_index", "Gera o INDEX.md da KB do repositório: todos os documentos por tipo, com o resumo de cada um.",
    {},
    async () => {
      const fs = await import("node:fs");
      const { kbContext, kbFiles } = await import("./kb/project.js");
      const { loadTemplate } = await import("./kb/template.js");
      const { buildIndex } = await import("./kb/docs.js");
      const ctx = await kbContext(process.cwd());
      fs.mkdirSync(ctx.kbDir, { recursive: true });
      fs.writeFileSync(path.join(ctx.kbDir, "INDEX.md"), buildIndex(kbFiles(ctx.kbDir), loadTemplate(ctx.config.template, ctx.repoDir).template));
      return text(`${ctx.root}/INDEX.md gerado.`);
    });

  tool("sisflow_kb_publish", "Publica a pasta da KB desta cópia direto na base de conhecimento do SisFlow, sem Git (sem commit nem PR). Cada documento novo ou alterado fica no SisFlow como edição do app; os iguais são pulados; um documento que alguém mudou no meio do caminho é listado e não é sobrescrito. Use na esteira de documentação só no SisFlow.",
    {},
    async () => {
      const { publishToApp } = await import("./kb/sync.js");
      const r = await publishToApp(api, await kb());
      return text(`Publicado no SisFlow: ${r.created.length} novo(s), ${r.updated.length} atualizado(s), ${r.unchanged} igual(is).`
        + (r.conflicts.length ? `\nNão sobrescritos (alguém mudou no SisFlow; revise e grave de novo com sisflow_kb_write): ${r.conflicts.join(", ")}` : ""));
    });

  // Publishing the working copy only makes sense from a person's session on the main branch: inside a run the
  // branch is not merged yet (main is mirrored by the Action / kb sync after the PR).
  if (!envRun) {
    tool("sisflow_kb_sync", "Envia a pasta da KB do repositório atual ao SisFlow (espelho: o que saiu do Git sai do SisFlow). Use na branch principal, depois do merge.",
      {},
      async () => {
        const { syncPush } = await import("./kb/sync.js");
        const ctx = await kb();
        const r = await syncPush(api, ctx);
        return text(`${r.created} novo(s), ${r.updated} atualizado(s), ${r.unchanged} igual(is), ${r.deleted} removido(s).`
          + (r.conflicts.length ? `\nEditados no SisFlow e ainda não no Git (mantidos; use sisflow_kb_pull): ${r.conflicts.join(", ")}` : ""));
      });
  }

  tool("sisflow_create_ticket", "Cria um work item (card) num projeto do SisFlow, com as mesmas regras do app. project aceita o id, o nome ou a chave do projeto. Use para abrir o card de onde uma esteira vai rodar (ex.: documentar o projeto) ou para registrar trabalho encontrado.",
    {
      project: z.string().min(1).max(200),
      title: z.string().min(1).max(240),
      description: z.string().max(100_000).optional(),
      acceptanceCriteria: z.string().max(100_000).optional(),
      type: z.enum(["improvement", "bug", "support"]).optional(),
      priority: z.enum(["low", "medium", "high", "critical"]).optional(),
      workItemKind: z.enum(["INITIATIVE", "EPIC", "FEATURE", "STORY", "TASK", "BUG", "INCIDENT", "REQUEST", "CHANGE"]).optional(),
      parentId: z.string().uuid().optional(),
    },
    async ({ project, ...rest }) => {
      const found = await findProjects(project);
      if (found.length !== 1) {
        throw new Error(found.length ? `Mais de um projeto casa com "${project}": ${found.map((s) => s.projectName).join(", ")}`
          : `Projeto "${project}" não encontrado. Projetos: ${(await api.kbSpaces()).map((s) => s.projectName).join(", ")}`);
      }
      const t = await api.createTicket({ projectId: found[0].projectId, ...rest });
      return text(`Criado SF-${t.code} "${t.title}" no projeto ${t.projectName} (id ${t.id}).`);
    });

  tool("sisflow_list_ado_work_items", "Lista work items do Azure DevOps (consulta padrão da conexão: abertos e atribuídos a você).",
    { connectionId: z.string().uuid().optional(), top: z.number().int().min(1).max(100).optional() },
    async ({ connectionId, top }) => {
      let id = connectionId;
      if (!id) {
        const conns = await api.adoConnections();
        if (!conns.length) throw new Error("Nenhuma conexão Azure DevOps configurada no SisFlow.");
        id = conns[0].id;
      }
      const items = await api.adoWorkItems(id, top || 30);
      return text(items.map((w) => `#${w.id} [${w.type} · ${w.state}] ${w.title}${w.assignedTo ? ` — ${w.assignedTo}` : ""}`).join("\n") || "Nenhum work item.");
    });

  tool("sisflow_play", "Dá play: enfileira um run da esteira de IA (o runner/monitor executa). Informe ticketCode (SisFlow), adoWorkItemId, ou project para rodar sem card, sobre o projeto inteiro (ex.: a esteira de documentação). project aceita o id, o nome ou a chave; title é opcional.",
    {
      ticketCode: z.number().int().optional(),
      project: z.string().min(1).max(200).optional(),
      title: z.string().max(300).optional(),
      runner: z.string().max(120).optional().describe("Máquina (nome) que executa; sem isso, a padrão do usuário. \"qualquer\" = a primeira livre das suas."),
      allowFallback: z.boolean().optional().describe("Se a máquina estiver cheia ou desligada, outra das suas pode pegar (padrão true)."),
      adoWorkItemId: z.number().int().optional(),
      adoConnectionId: z.string().uuid().optional(),
      workflowId: z.string().uuid().optional(),
      repository: z.string().max(255).optional(),
      baseBranch: z.string().max(255).optional(),
      extraInstructions: z.string().max(8000).optional(),
    },
    async ({ project, runner, ...args }) => {
      const body = { ...args };
      if (runner && /^(qualquer|any)$/i.test(runner.trim())) body.anyRunner = true;
      else if (runner) {
        const machines = await api.runners();
        const wanted = runner.trim().toLowerCase();
        const found = machines.filter((m) => m.id === runner.trim() || m.name.toLowerCase() === wanted);
        const list = found.length ? found : machines.filter((m) => m.name.toLowerCase().includes(wanted));
        if (list.length !== 1) throw new Error(list.length ? `Mais de uma máquina casa com "${runner}": ${list.map((m) => m.name).join(", ")}`
          : `Máquina "${runner}" não encontrada. Suas máquinas: ${machines.map((m) => m.name).join(", ") || "nenhuma"}`);
        body.runnerId = list[0].id;
      }
      if (project) {
        const found = await findProjects(project);
        if (found.length !== 1) {
          const spaces = found.length ? found : await api.kbSpaces();
          throw new Error(found.length ? `Mais de um projeto casa com "${project}": ${found.map((s) => s.projectName).join(", ")}`
            : `Projeto "${project}" não encontrado. Projetos: ${spaces.map((s) => s.projectName).join(", ")}`);
        }
        body.projectId = found[0].projectId;
      }
      if (body.adoWorkItemId && !body.adoConnectionId) {
        const conns = await api.adoConnections();
        if (!conns.length) throw new Error("Nenhuma conexão Azure DevOps configurada.");
        body.adoConnectionId = conns[0].id;
      }
      const run = await api.start(body);
      return text(`Run enfileirado: ${run.itemKey} · ${run.title} · workflow "${run.workflowName}" · branch ${run.branchName}${run.targetRunnerName ? ` · máquina ${run.targetRunnerName}${run.allowFallback ? " (ou outra sua, se estiver cheia)" : ""}` : ""} (id ${run.id}).`);
    });

  /** Projects matching an id, name or key (exact first, then by part of the name). */
  async function findProjects(project) {
    const spaces = await api.kbSpaces();
    const wanted = project.trim().toLowerCase();
    const matches = spaces.filter((s) => s.projectId === project.trim() || s.projectName.toLowerCase() === wanted || (s.projectKey || "").toLowerCase() === wanted);
    return matches.length ? matches : spaces.filter((s) => s.projectName.toLowerCase().includes(wanted));
  }

  await server.connect(new StdioServerTransport());
}
