import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { createClient, sleep } from "./api.js";

const text = (value) => ({ content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }] });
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

  tool("sisflow_list_runs", "Lista os runs recentes da esteira iniciados por você.",
    { limit: z.number().int().min(1).max(50).optional() },
    async ({ limit }) => {
      const runs = await api.myRuns(limit || 15);
      return text(runs.map((r) => `${r.status.padEnd(16)} ${r.itemKey} · ${r.title} · ${r.workflowName}${r.pullRequestUrl ? ` · ${r.pullRequestUrl}` : ""} (id ${r.id})`).join("\n") || "Nenhum run.");
    });

  tool("sisflow_list_workflows", "Lista os workflows configurados (o padrão é usado quando nenhum é informado).", {},
    async () => text(await api.workflows()));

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

  tool("sisflow_play", "Dá play em um card: enfileira um run da esteira de IA (o runner/monitor executa). Informe ticketCode (SisFlow) ou adoWorkItemId.",
    {
      ticketCode: z.number().int().optional(),
      adoWorkItemId: z.number().int().optional(),
      adoConnectionId: z.string().uuid().optional(),
      workflowId: z.string().uuid().optional(),
      repository: z.string().max(255).optional(),
      baseBranch: z.string().max(255).optional(),
      extraInstructions: z.string().max(8000).optional(),
    },
    async (args) => {
      const body = { ...args };
      if (body.adoWorkItemId && !body.adoConnectionId) {
        const conns = await api.adoConnections();
        if (!conns.length) throw new Error("Nenhuma conexão Azure DevOps configurada.");
        body.adoConnectionId = conns[0].id;
      }
      const run = await api.start(body);
      return text(`Run enfileirado: ${run.itemKey} · ${run.title} · workflow "${run.workflowName}" · branch ${run.branchName} (id ${run.id}).`);
    });

  await server.connect(new StdioServerTransport());
}
