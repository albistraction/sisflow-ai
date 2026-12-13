import fs from "node:fs";
import { runClaude, writeMcpConfig } from "./claude.js";
import { git, run as runProc, which, setGitCredential } from "./proc.js";
import { prepareScratch, prepareWorktree, removeWorktree } from "./workspace.js";
import { hasGh, createPullRequest as ghCreatePullRequest } from "./gh.js";
import { render, runVars, azureId } from "./template.js";
import { parseRemote } from "./repo-ref.js";
import { activeWorkspaces, uploadDiff } from "./remote.js";
import { sleep } from "./api.js";
import { fetchPrChecks, describeChecks } from "./pr-checks.js";
import { resolveFolderAccess, SPECIAL_FOLDERS } from "./folders.js";
import { askForText, commitConvention, commitPrompt, prDescriptionPrompt, pullRequestTemplate } from "./writing.js";

class Canceled extends Error {}

/**
 * Executes one claimed run end-to-end. The server is the source of truth for status;
 * the runner reports every step and stops when the run is canceled in the app.
 */
export async function executeRun(api, config, run, logger = console) {
  const workflow = run.workflow || {};
  const steps = workflow.steps || [];
  const state = { summary: "", prUrl: run.pullRequestUrl || "", sessionId: null, changed: false, pushed: false, extraDirs: [] };
  const abort = new AbortController();
  const workspaceKey = run.workspaceKey || run.id;
  let ws = null;
  let mcpFile = null;

  // Batched event shipping (keeps the API chatty-free).
  let queue = [];
  const flush = async () => {
    if (!queue.length) return;
    const batch = queue.splice(0, 100);
    await api.events(run.id, batch).catch((e) => logger.warn(`[${run.itemKey}] falha ao enviar eventos: ${e.message}`));
  };
  const flusher = setInterval(flush, 2000);
  let currentStep = null;
  const emit = (level, kind, message) => {
    if (!message) return;
    queue.push({ stepIndex: currentStep, level, kind, message: String(message).slice(0, 8000) });
    if (level !== "DEBUG") logger.log(`[${run.itemKey}] ${message.split("\n")[0].slice(0, 200)}`);
    if (queue.length >= 50) flush();
  };

  // Heartbeat + cancellation watch.
  let lastStatus = "CLAIMED";
  const beat = setInterval(async () => {
    try {
      const hb = await api.heartbeat(run.id);
      lastStatus = hb.status;
      if (hb.status === "CANCELED") abort.abort();
    } catch (e) {
      if (e.status === 404) abort.abort();
    }
  }, 20_000);
  const checkCanceled = () => { if (abort.signal.aborted) throw new Canceled("Run cancelado no app"); };

  try {
    if (run.gitCredential?.token) {
      setGitCredential(run.gitCredential.host, run.gitCredential.token);
      emit("INFO", "RUNNER", `git e gh usam o token do GitHub salvo no SisFlow para ${run.gitCredential.host}.`);
    }
    emit("INFO", "RUNNER", `Runner ${config.runnerName} preparando workspace…`);
    let startAt = Math.max(0, Math.min(Number(run.resumeFromStep) || 0, steps.length));
    activeWorkspaces.add(workspaceKey);
    const noBranch = workflow.useWorktree === false;
    const prepare = noBranch ? prepareScratch : prepareWorktree;
    ws = await prepare(config, run, (m) => emit("DEBUG", "GIT", m), { resume: startAt > 0 || !!run.continueWorkspace });
    ws.branch = run.branchName;
    state.baseBranch = ws.baseBranch;
    if (run.continueWorkspace) {
      // Follow-up ("Pedir ajuste"): same worktree and Claude session as the previous run.
      state.summary = run.resultSummary || "";
      state.sessionId = ws.source === "worktree" ? run.agentSessionId || null : null;
      state.resumedSession = !!state.sessionId;
      emit(ws.source === "base" ? "WARN" : "INFO", "RUNNER", ws.source === "base"
        ? "O trabalho anterior não está nesta máquina nem no remote; o ajuste parte da branch base."
        : `Continuando o trabalho do run anterior${ws.source === "remote" ? " (código vindo da branch no remote)" : ""}.`);
    }
    if (startAt > 0) {
      const needsCode = steps.slice(0, startAt).some((s) => ["AGENT", "SHELL", "GIT_COMMIT"].includes(s.type));
      if (ws.source === "base" && needsCode && !noBranch) {
        emit("WARN", "RUNNER", "O trabalho da tentativa anterior não está nesta máquina nem no remote; recomeçando do primeiro passo.");
        startAt = 0;
      } else {
        state.summary = run.resultSummary || "";
        // The Claude session lives on the machine/folder that ran it: only continue it in the same worktree.
        state.sessionId = ws.source === "worktree" ? run.agentSessionId || null : null;
        state.resumedSession = !!state.sessionId;
        emit("INFO", "RUNNER", `Continuando a partir do passo ${startAt + 1} ("${steps[startAt]?.name}"); os anteriores foram aproveitados da tentativa anterior${ws.source === "remote" ? " (código vindo da branch no remote)" : ""}.`);
      }
    }
    emit("INFO", "RUNNER", noBranch ? `Workflow sem branch: pasta de trabalho em ${ws.dir}.`
      : `Workspace pronto em ${ws.dir} (branch ${run.branchName}${ws.source === "base" ? ` a partir de ${ws.baseBranch}` : ""}).`);
    mcpFile = writeMcpConfig(run.id, workflow, run.githubMcp);
    // Resuming past a "Liberar pasta" step: the folder it opened stays open for the steps that follow.
    for (const step of steps.slice(0, startAt)) {
      if (step.type !== "FOLDER_ACCESS") continue;
      try { addFolder(state, resolveFolderAccess(step, { repos: config.repos }), step, emit); } catch (e) { emit("WARN", "FOLDER", `Pasta do passo "${step.name}" não foi liberada de novo: ${e.message}`); }
    }

    for (let i = startAt; i < steps.length; i++) {
      checkCanceled();
      const step = steps[i];
      currentStep = i;
      await api.step(run.id, i, "STARTED");
      let outcome;
      try {
        outcome = await executeStep({ api, config, run, workflow, step, index: i, state, ws, mcpFile, emit, signal: abort.signal, checkCanceled, getStatus: () => lastStatus });
      } catch (e) {
        if (e instanceof Canceled || abort.signal.aborted) throw new Canceled("Run cancelado no app");
        await flush();
        await api.step(run.id, i, "FAILED", e.message).catch(() => {});
        if (step.continueOnError) { emit("WARN", "RUNNER", `Passo "${step.name}" falhou mas continueOnError=true; seguindo.`); continue; }
        throw e;
      }
      await flush();
      await api.step(run.id, i, outcome?.skipped ? "SKIPPED" : "SUCCEEDED", outcome?.summary);
      if (!ws.scratch && ["AGENT", "SHELL", "GIT_COMMIT"].includes(step.type)) await uploadDiff(api, run.id, ws);
    }

    currentStep = null;
    await flush();
    await api.complete(run.id, { status: "SUCCEEDED", summary: state.summary?.slice(0, 8000), pullRequestUrl: state.prUrl || undefined });
    logger.log(`[${run.itemKey}] ✔ concluído${state.prUrl ? ` · PR ${state.prUrl}` : ""}`);
    if (!config.keepWorktrees) await removeWorktree(ws);
  } catch (e) {
    await flush();
    if (e instanceof Canceled) {
      logger.warn(`[${run.itemKey}] cancelado no app; worktree mantido em ${ws?.dir || "-"}`);
    } else {
      logger.error(`[${run.itemKey}] ✖ ${e.message}`);
      emit("ERROR", "RUNNER", `${e.message}${ws ? `\n\nWorktree preservado para inspeção: ${ws.dir}` : ""}`);
      await flush();
      await api.complete(run.id, { status: "FAILED", error: e.message.slice(0, 2000), summary: state.summary?.slice(0, 8000) || undefined }).catch(() => {});
    }
  } finally {
    if (ws && !ws.scratch) await uploadDiff(api, run.id, ws);
    activeWorkspaces.delete(workspaceKey);
    clearInterval(flusher);
    clearInterval(beat);
    if (mcpFile) fs.rmSync(mcpFile, { force: true });
  }
}

async function executeStep(ctx) {
  const { api, config, run, workflow, step, index, state, ws, mcpFile, emit, signal, checkCanceled, getStatus } = ctx;
  const vars = () => runVars(run, state);

  if (ws.scratch && ["GIT_COMMIT", "GIT_PUSH", "OPEN_PR", "PR_CHECKS"].includes(step.type)) {
    throw new Error(`O passo "${step.name}" precisa de uma branch, e este workflow roda sem branch.`);
  }

  switch (step.type) {
    case "AGENT": {
      if (step.newSession && state.sessionId) {
        // Step option "sessão nova": nothing of the earlier steps' conversation, only the card context and what is on disk.
        emit("INFO", "AGENT", `"${step.name}" começa em uma sessão nova do Claude.`);
        state.sessionId = null;
        state.resumedSession = false;
      }
      emit("INFO", "AGENT", `Claude Code trabalhando em "${step.name}"…`);
      const callClaude = () => runClaude(config, {
        cwd: ws.dir,
        prompt: buildPrompt(run, workflow, step, vars(), !state.sessionId, state.extraDirs, ws),
        addDirs: state.extraDirs,
        sessionId: state.sessionId,
        mcpConfig: mcpFile,
        model: step.model || workflow.model,
        permissionMode: step.permissionMode || workflow.permissionMode || "acceptEdits",
        allowedTools: workflow.allowedTools,
        allMcp: true,
        sisflowMcp: workflow.sisflowMcp !== false,
        maxTurns: step.maxTurns,
        timeoutMinutes: step.timeoutMinutes,
        signal,
        onEvent: emit,
      });
      let res;
      try {
        res = await callClaude();
      } catch (err) {
        if (!state.resumedSession || !/conversation|session/i.test(err.message)) throw err;
        res = { isError: true, result: err.message };
      }
      if (state.resumedSession && res.isError && !signal.aborted && /conversation|session/i.test(res.result || "")) {
        // The previous attempt's session could not be resumed (cleared, other machine...): start a fresh one with full context.
        emit("WARN", "AGENT", "Não deu para retomar a sessão anterior do Claude; iniciando uma nova com o contexto do card.");
        state.sessionId = null;
        res = await callClaude();
      }
      state.resumedSession = false;
      checkCanceled();
      state.sessionId = res.sessionId;
      if (res.sessionId) api.result(run.id, { agentSessionId: res.sessionId }).catch(() => {});
      if (res.result) state.summary = res.result.trim();
      const meta = [res.turns && `${res.turns} turnos`, res.cost != null && `US$ ${res.cost.toFixed(2)}`].filter(Boolean).join(" · ");
      if (res.isError) throw new Error(`Claude terminou com erro${meta ? ` (${meta})` : ""}: ${res.result?.slice(0, 1000) || "sem detalhes"}`);
      return { summary: `${res.result?.slice(0, 6000) || ""}${meta ? `\n\n_${meta}_` : ""}` };
    }

    case "SHELL": {
      if (!config.allowShell) throw new Error("Passos SHELL estão desabilitados neste runner. Habilite com: sisflow-agent config set allowShell true");
      const command = render(step.command, vars());
      emit("INFO", "SHELL", `$ ${command}`);
      const res = await runProc(command, [], { cwd: ws.dir, shell: true, signal, timeoutMs: (step.timeoutMinutes || 30) * 60_000 });
      const out = `${res.stdout}\n${res.stderr}`.trim().slice(-4000);
      if (res.code !== 0) throw new Error(`Comando saiu com código ${res.code}\n\n${out}`);
      return { summary: out ? "```\n" + out.slice(-3000) + "\n```" : "OK" };
    }

    case "GIT_COMMIT": {
      await git(ws.dir, ["add", "-A"]);
      const status = await git(ws.dir, ["status", "--porcelain"]);
      if (!status) {
        const ahead = ws.remote ? await git(ws.dir, ["rev-list", "--count", `origin/${ws.baseBranch}..HEAD`]).catch(() => "0") : "0";
        if (ahead !== "0") { state.changed = true; return { skipped: true, summary: "Nada novo para commitar (o agente já criou commits)." }; }
        return { skipped: true, summary: "Nenhuma alteração no working tree." };
      }
      const azure = azureId(run);
      const template = step.message ? render(step.message, vars()) : "";
      // The project's own commit convention wins over the workflow's template: Claude writes the message following it.
      const sources = commitConvention(ws.dir);
      let message = "";
      if (sources.length) {
        emit("INFO", "GIT", `O projeto define o padrão de commit (${sources.join(", ")}); a mensagem segue o projeto.`);
        try {
          message = await askForText(ctx, commitPrompt({ sources, key: run.itemKey, title: run.title, azureId: azure, fallback: template,
            extra: step.prompt ? render(step.prompt, vars()) : "" }));
        } catch (e) {
          if (signal.aborted) throw e;
          emit("WARN", "GIT", `Não deu para escrever o commit no padrão do projeto (${e.message.slice(0, 200)}); usando o do workflow.`);
        }
        checkCanceled();
      }
      if (!message) {
        message = template || render("{key}: {title}", vars());
        // Azure DevOps links the commit to the work item through "AB#<id>". With a project convention, Claude places it.
        if (azure && !message.includes(`AB#${azure}`)) message += `\n\nAB#${azure}`;
      }
      await git(ws.dir, ["commit", "-F", "-"], { input: message });
      state.changed = true;
      const files = status.split("\n").length;
      return { summary: `Commit criado com ${files} arquivo(s).\n\n${await git(ws.dir, ["log", "-1", "--stat", "--format=%h %s"])}`.slice(0, 4000) };
    }

    case "GIT_PUSH": {
      if (!ws.remote) return { skipped: true, summary: "Repositório sem remote origin." };
      const ahead = await git(ws.dir, ["rev-list", "--count", `origin/${ws.baseBranch}..HEAD`]).catch(() => "1");
      if (ahead === "0") return { skipped: true, summary: "Branch sem commits novos; nada para enviar." };
      await git(ws.dir, ["push", "--force-with-lease", "-u", "origin", `HEAD:refs/heads/${run.branchName}`], { timeoutMs: 5 * 60_000 });
      state.pushed = true;
      return { summary: `Branch ${run.branchName} enviada para origin.` };
    }

    case "OPEN_PR": {
      if (!state.pushed && ws.remote) {
        // Resumed run (or push skipped because a previous attempt already sent it): the branch on origin is enough.
        const onRemote = await git(ws.dir, ["ls-remote", "--heads", "origin", run.branchName], { timeoutMs: 60_000 }).catch(() => "");
        if (onRemote.trim()) state.pushed = true;
      }
      if (!state.pushed) return { skipped: true, summary: "Nada foi enviado; PR não aberto." };
      const title = `${run.itemKey}: ${run.title}`.slice(0, 400);
      const draft = step.draft !== false;
      const target = step.targetBranch || state.baseBranch;
      // Instructions on the step: Claude writes the description following them, and it takes the place of {summary}.
      let written = "";
      if (step.prompt && step.prompt.trim()) {
        emit("INFO", "PULL_REQUEST", "Escrevendo a descrição do PR conforme as instruções do workflow…");
        try {
          written = await askForText(ctx, prDescriptionPrompt({ instructions: render(step.prompt, vars()), template: pullRequestTemplate(ws.dir),
            key: run.itemKey, title: run.title, base: target }));
        } catch (e) {
          if (signal.aborted) throw e;
          emit("WARN", "PULL_REQUEST", `Não deu para escrever a descrição com as instruções (${e.message.slice(0, 200)}); usando o resumo do agente.`);
        }
        checkCanceled();
      }
      const body = step.message || "{summary}";
      const description = written && !body.includes("{summary}") ? written : render(body, written ? { ...vars(), summary: written } : vars());
      const repo = run.repositoryInfo;
      const viaServer = repo?.pullRequestVia === "SERVER" || (!repo && run.ado?.canOpenPullRequest);
      let serverPrError = null;
      if (viaServer) {
        // Token saved in SisFlow (GitHub) or the ADO connection's PAT: the server opens it.
        try {
          const res = await api.pullRequest(run.id, { title, description, draft, targetBranch: target, sourceBranch: run.branchName });
          state.prUrl = res.url;
          return { summary: `PR: ${res.url}` };
        } catch (e) {
          // GitHub hid the repository from the SisFlow server (organizations that only accept their own network, or a token
          // that works for git but not from outside). This machine pushed the branch, so try from here before giving up.
          const github = repo && repo.provider !== "AZURE_REPOS";
          if (!github || !/GITHUB_(NOT_FOUND|FORBIDDEN|UNAUTHORIZED)/.test(e.message)) throw e;
          serverPrError = e;
          emit("WARN", "PULL_REQUEST", `O servidor do SisFlow não conseguiu abrir o PR (${e.message.slice(0, 200)}). Tentando a partir desta máquina…`);
        }
      }
      const ref = repo && repo.provider !== "AZURE_REPOS" ? repo
        : parseRemote(await git(ws.dir, ["remote", "get-url", "origin"]).catch(() => ""));
      const pr = { title, draft, target, body: `${description}\n\n---\n🤖 Gerado pela esteira de IA do SisFlow · ${run.runUrl}` };
      let url;
      if (ref && ref.provider !== "AZURE_REPOS") {
        try {
          url = await openGithubPrOnRunner(ctx, ref, pr);
        } catch (e) {
          // Both ways failed: show both reasons, the server's first.
          if (serverPrError) throw new Error(`${serverPrError.message}\n\nA partir desta máquina também não deu: ${e.message}`);
          throw e;
        }
      } else {
        url = await openAzurePrWithCli(ws, run, { title, description, draft, target });
      }
      state.prUrl = url;
      await api.result(run.id, { pullRequestUrl: url });
      return { summary: `PR: ${url}` };
    }

    case "SET_STATE": {
      const res = await api.state(run.id, render(step.state, vars()));
      return res?.applied ? { summary: `Card movido para ${res.state}.` } : { skipped: true, summary: `Estado ${step.state} não aplicável.` };
    }

    case "COMMENT": {
      await api.comment(run.id, render(step.message, vars()));
      return { summary: "Comentário publicado." };
    }

    case "APPROVAL": {
      await api.approval(run.id, render(step.message, vars()));
      emit("WARN", "APPROVAL", "Aguardando aprovação no SisFlow…");
      for (;;) {
        checkCanceled();
        await sleep(5000);
        const hb = await api.heartbeat(run.id);
        if (hb.status === "CANCELED") checkCanceled();
        if (hb.status === "RUNNING" && hb.approved) return { summary: "Aprovado." };
        if (hb.status === "CANCELED" || getStatus() === "CANCELED") throw new Error("Run cancelado durante a aprovação");
      }
    }

    case "FOLDER_ACCESS": {
      const dir = resolveFolderAccess(step, { repos: config.repos });
      addFolder(state, dir, step, emit);
      return { summary: `Os próximos passos do Claude podem ler e editar ${dir}.` };
    }

    case "PR_CHECKS": {
      if (!state.prUrl) return { skipped: true, summary: "Sem pull request neste run; nada para acompanhar." };
      // A pipeline takes a moment to show up after the PR opens: only conclude "none" after the grace period.
      const pollMs = config.prChecksPollMs ?? 20_000;
      const graceMs = config.prChecksGraceMs ?? 90_000;
      const limitMs = (step.timeoutMinutes || 30) * 60_000;
      const started = Date.now();
      emit("INFO", "PR_CHECKS", `Acompanhando a pipeline de ${state.prUrl}…`);
      let last = "";
      for (;;) {
        checkCanceled();
        let snapshot;
        try {
          snapshot = await (config.fetchPrChecks || fetchPrChecks)(state.prUrl);
        } catch (e) {
          return { skipped: true, summary: `Não deu para ler a pipeline do PR neste runner: ${e.message.slice(0, 600)}` };
        }
        await api.prChecks(run.id, snapshot).catch((e) => emit("WARN", "PR_CHECKS", `Falha ao enviar a pipeline ao SisFlow: ${e.message}`));
        const text = describeChecks(snapshot);
        if (text !== last) { emit("INFO", "PR_CHECKS", text); last = text; }
        if (snapshot.status === "SUCCESS") return { summary: `Pipeline do PR passou.\n\n${text}` };
        if (snapshot.status === "FAILED") throw new Error(`Pipeline do PR falhou.\n\n${text}`);
        const waited = Date.now() - started;
        if (snapshot.status === "NONE" && waited >= graceMs) return { skipped: true, summary: "O PR não tem pipeline." };
        if (waited >= limitMs) return { skipped: true, summary: `A pipeline ainda não terminou após ${step.timeoutMinutes || 30} min; atualize pelo card.\n\n${text}` };
        await sleep(pollMs);
      }
    }

    default:
      return { skipped: true, summary: `Tipo de passo desconhecido: ${step.type}` };
  }
}

function addFolder(state, dir, step, emit) {
  if (!state.extraDirs.includes(dir)) state.extraDirs.push(dir);
  emit("INFO", "FOLDER", `Pasta liberada para o Claude (${SPECIAL_FOLDERS[step.folder] || step.folder}): ${dir}`);
}

function buildPrompt(run, workflow, step, vars, first, extraDirs = [], ws = {}) {
  const parts = [];
  if (first) {
    if (workflow.systemPrompt) parts.push(render(workflow.systemPrompt, vars));
    parts.push("# Contexto do card\n\n" + run.taskContext);
    if (run.extraInstructions) parts.push("## Instruções adicionais de quem iniciou\n\n" + run.extraInstructions);
    parts.push(
      [
        "## Ambiente de execução",
        ...(ws.scratch ? [
        `- Este workflow roda sem repositório e sem branch: a pasta atual (${ws.dir}) é só deste run, para os seus arquivos de trabalho (anotações, casos de teste, relatórios). Não há código para alterar aqui.`,
        ] : [
        `- Repositório: ${run.repository || "(local)"} · branch de trabalho: ${run.branchName} · base: ${vars.baseBranch}`,
        "- Você está em um git worktree dedicado a este card. Não troque de branch e não faça push (o workflow faz).",
        ]),
        ...(workflow.sisflowMcp === false ? ["- Este workflow roda sem o MCP do SisFlow: trabalhe com o contexto acima; registre suposições no resumo final."] : [
        "- Ferramentas MCP `sisflow` disponíveis: sisflow_get_task (contexto completo), sisflow_log (registrar progresso no app), sisflow_comment (comentar no card).",
        "- Antes de implementar, consulte pelo MCP do SisFlow o que o contexto cita e você não tem por inteiro: use sisflow_get_work_item com a referência (AB#123, SF-45) para ler o pai, os filhos e os itens relacionados.",
        "- Dúvida que bloqueia ou muda a implementação (requisito ambíguo, decisão de produto, credencial que falta): pergunte com sisflow_ask e espere a resposta; quem iniciou o run responde pelo SisFlow. Não use para o que você consegue decidir lendo o código.",
        ]),
        `- Acompanhe em: ${run.runUrl}`,
      ].join("\n"),
    );
  }
  if (extraDirs.length) parts.push(`## Pastas fora do projeto liberadas\n\nAlém do worktree, você pode ler e editar:\n${extraDirs.map((d) => `- ${d}`).join("\n")}\nMexa nelas só no que a tarefa pedir.`);
  parts.push(`# ${first ? "Sua tarefa" : "Próximo passo"}: ${step.name}\n\n${render(step.prompt, vars)}`);
  return parts.join("\n\n");
}

/** Name of a GitHub MCP server available to this run (workflow option or one declared in the workflow), if any. */
export function githubMcpServer(mcpFile) {
  try {
    const servers = JSON.parse(fs.readFileSync(mcpFile, "utf8")).mcpServers || {};
    return Object.keys(servers).find((k) => k !== "sisflow" && /github/i.test(k)) || null;
  } catch { return null; }
}

/** PR on GitHub / GitHub Enterprise from the runner: GitHub MCP first, then gh, else a clear failure. */
async function openGithubPrOnRunner(ctx, ref, { title, body, draft, target }) {
  const { config, run, workflow, step, ws, mcpFile, emit, signal } = ctx;
  const mcp = githubMcpServer(mcpFile);
  let mcpError = null;
  if (mcp) {
    emit("INFO", "PULL_REQUEST", `Abrindo PR em ${ref.host} pelo MCP "${mcp}"…`);
    try {
      return await openPrWithMcp({ config, run, workflow, step, ws, mcpFile, emit, signal, server: mcp, ref, title, body, draft, target });
    } catch (e) {
      mcpError = e;
      if (!hasGh()) throw e;
      emit("WARN", "PULL_REQUEST", `MCP não conseguiu abrir o PR (${e.message.slice(0, 300)}); tentando com o gh.`);
    }
  }
  if (hasGh()) {
    emit("INFO", "PULL_REQUEST", `Abrindo PR em ${ref.host} com o gh local…`);
    return ghCreatePullRequest({ host: ref.host, owner: ref.owner, name: ref.name, head: run.branchName, base: target, title, body, draft, cwd: ws.dir });
  }
  throw mcpError || new Error(`Sem como abrir o PR em ${ref.host}: salve um token do GitHub em Esteira de IA → Configurar → Repositórios → Contas Git, `
    + `ligue "MCP do GitHub" no workflow, ou instale o GitHub CLI (gh auth login --hostname ${ref.host}).`);
}

/** Asks Claude to open the PR with the GitHub MCP tool and returns the URL it reports. */
async function openPrWithMcp({ config, run, workflow, step, ws, mcpFile, emit, signal, server, ref, title, body, draft, target }) {
  const prompt = [
    `Abra um pull request usando SOMENTE a ferramenta do servidor MCP "${server}" (create_pull_request). Não altere arquivos nem rode git.`,
    `- owner: ${ref.owner}`, `- repo: ${ref.name}`, `- head: ${run.branchName}`, `- base: ${target}`, `- draft: ${draft}`,
    `- title: ${title}`, "- body (use exatamente o texto entre as linhas ===):", "===", body, "===",
    "Se já existir um PR aberto para essa branch, use o existente.",
    "Responda apenas com a URL do pull request, ou com ERRO: <motivo> se não conseguir.",
  ].join("\n");
  const res = await runClaude(config, {
    cwd: ws.dir, prompt, mcpConfig: mcpFile, model: step.model || workflow.model, permissionMode: "dontAsk",
    allowedTools: `mcp__${server}`, maxTurns: 8, timeoutMinutes: 10, signal, onEvent: emit,
  });
  const url = (res.result || "").match(/https:\/\/\S+?\/pull\/\d+/)?.[0];
  if (!url) throw new Error(`MCP "${server}" não abriu o PR: ${(res.result || "sem resposta").slice(0, 500)}`);
  return url;
}

async function openAzurePrWithCli(ws, run, { title, description, draft, target }) {
  const remote = await git(ws.dir, ["remote", "get-url", "origin"]);
  if (/(dev\.azure\.com|visualstudio\.com)/i.test(remote) && which("az").length) {
    const args = ["repos", "pr", "create", "--title", title, "--description", description.slice(0, 3900), "--source-branch", run.branchName,
      "--target-branch", target, "--detect", "true", "--output", "json"];
    if (draft) args.push("--draft", "true");
    if (run.adoWorkItemId) args.push("--work-items", String(run.adoWorkItemId));
    const res = await runProc(process.platform === "win32" ? "az.cmd" : "az", args, { cwd: ws.dir, shell: process.platform === "win32" });
    if (res.code !== 0) throw new Error(`az repos pr create falhou: ${res.stderr.trim().slice(0, 1000)}`);
    const pr = JSON.parse(res.stdout);
    return pr.repository?.webUrl ? `${pr.repository.webUrl}/pullrequest/${pr.pullRequestId}` : String(pr.url);
  }
  throw new Error("Sem como abrir o PR no Azure Repos: ligue o repositório a uma conexão ADO (o servidor abre com o PAT) ou instale e autentique o az.");
}
