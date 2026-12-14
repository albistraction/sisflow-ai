import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { run, resolveClaude } from "./proc.js";

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../bin/sisflow-agent.js");

/** Writes the MCP config for one run: the built-in sisflow server (run-scoped) + servers configured in the workflow. */
export function writeMcpConfig(runId, workflow, githubMcp) {
  const servers = { ...(workflow?.mcpServers || {}) };
  if (githubMcp?.token && !servers.github) {
    // GitHub MCP with the user's stored token (workflow option "MCP do GitHub"). The file is 0600 and deleted after the run.
    const env = { GITHUB_PERSONAL_ACCESS_TOKEN: githubMcp.token };
    if (githubMcp.host && githubMcp.host !== "github.com") env.GITHUB_HOST = `https://${githubMcp.host}`;
    servers.github = process.platform === "win32"
      ? { type: "stdio", command: "cmd", args: ["/c", "npx", "-y", "@modelcontextprotocol/server-github"], env }
      : { type: "stdio", command: "npx", args: ["-y", "@modelcontextprotocol/server-github"], env };
  }
  // Workflow option "MCP do SisFlow" (on unless turned off): without it the agent works only from the context it was given.
  if (workflow?.sisflowMcp !== false) {
    servers.sisflow = {
      type: "stdio",
      command: process.execPath,
      args: [BIN, "mcp"],
      env: { SISFLOW_RUN_ID: runId, ...(process.env.SISFLOW_HOME ? { SISFLOW_HOME: process.env.SISFLOW_HOME } : {}) },
    };
  } else {
    delete servers.sisflow;
  }
  const file = path.join(os.tmpdir(), `sisflow-mcp-${runId}.json`);
  fs.writeFileSync(file, JSON.stringify({ mcpServers: servers }, null, 2), { mode: 0o600 });
  return file;
}

function sanitizeTools(value) {
  return (value || "").split(/[,\s]+/).map((t) => t.trim()).filter((t) => /^[A-Za-z0-9_*:().\-/ ]+$/.test(t)).join(",");
}

/**
 * Runs Claude Code headless. Streams progress through onEvent(level, kind, message).
 * Returns { result, sessionId, isError, cost, turns }.
 */
/**
 * Names of the MCP servers Claude Code loads on this machine for a run: the run's own config (workflow servers),
 * the user's servers (~/.claude.json, global and per project) and the repository's .mcp.json.
 * Used to allow all of them at once (runner option allowAllMcp); a name that does not load is harmless.
 */
export function mcpServerNames({ cwd, mcpConfig, home = os.homedir(), extra = [] } = {}) {
  const names = new Set();
  const add = (servers) => { for (const n of Object.keys(servers || {})) if (/^[A-Za-z0-9_-]{1,100}$/.test(n)) names.add(n); };
  const read = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
  if (mcpConfig) add(read(mcpConfig)?.mcpServers);
  if (cwd) add(read(path.join(cwd, ".mcp.json"))?.mcpServers);
  const dirs = [home, process.env.CLAUDE_CONFIG_DIR].filter(Boolean);
  for (const dir of dirs) {
    const user = read(path.join(dir, ".claude.json"));
    add(user?.mcpServers);
    for (const project of Object.values(user?.projects || {})) add(project?.mcpServers);
  }
  add(Object.fromEntries((Array.isArray(extra) ? extra : String(extra || "").split(/[,\s]+/)).filter(Boolean).map((n) => [n, true])));
  return [...names].sort();
}

export async function runClaude(config, { cwd, prompt, sessionId, mcpConfig, model, permissionMode, allowedTools, allMcp, sisflowMcp = true, maxTurns, addDirs = [], timeoutMinutes, signal, onEvent }) {
  const { cmd, pre, shell } = resolveClaude(config);
  const q = (s) => (shell ? `"${String(s).replace(/"/g, '\\"')}"` : String(s));
  const args = [...pre, "-p", "--output-format", "stream-json", "--verbose"];
  if (sessionId) args.push("--resume", q(sessionId));
  if (mcpConfig) args.push("--mcp-config", q(mcpConfig));
  if (permissionMode) args.push("--permission-mode", q(permissionMode));
  if (model) args.push("--model", q(model));
  if (maxTurns) args.push("--max-turns", String(maxTurns));
  // Folders outside the worktree opened by a "Liberar pasta" step (FOLDER_ACCESS).
  for (const dir of addDirs) args.push("--add-dir", q(dir));
  const tools = sanitizeTools(allowedTools);
  // The sisflow MCP tools are always allowed so the agent can log progress without prompting.
  // Runner option allowAllMcp (on by default): every MCP server this machine has is allowed, not only the ones the workflow lists.
  const mcp = allMcp && config.allowAllMcp !== false
    ? mcpServerNames({ cwd, mcpConfig, extra: config.mcpServers }).map((n) => `mcp__${n}`)
    : [];
  // With the workflow's "MCP do SisFlow" off, a sisflow server registered in the user's own Claude Code config stays out too.
  const allowed = [...new Set(["mcp__sisflow", ...mcp, ...tools.split(",")])].filter(Boolean)
    .filter((t) => sisflowMcp || !/^mcp__sisflow(__|$)/.test(t));
  args.push("--allowedTools", q(allowed.join(",")));
  if (!sisflowMcp) args.push("--disallowedTools", q("mcp__sisflow"));

  let result = "";
  let newSession = sessionId;
  let isError = false;
  let cost = null;
  let turns = null;

  // The step is over once Claude prints its result. If the process still does not end (something it started in the
  // background keeps it alive), stop it after a grace period instead of holding the run until the timeout.
  const stop = new AbortController();
  const forward = () => stop.abort();
  signal?.addEventListener("abort", forward, { once: true });
  if (signal?.aborted) stop.abort();
  let afterResult = null;

  const res = await run(cmd, args, {
    cwd,
    shell,
    input: prompt,
    signal: stop.signal,
    timeoutMs: (timeoutMinutes || 60) * 60_000,
    // sisflow_ask blocks until a person answers in the app: give MCP tool calls room for that wait.
    env: { CLAUDE_CODE_ENTRYPOINT: "sisflow-agent", MCP_TOOL_TIMEOUT: process.env.MCP_TOOL_TIMEOUT || String(65 * 60_000) },
    onStdoutLine: (line) => {
      if (!line.trim().startsWith("{")) return;
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      if (msg.type === "system" && msg.subtype === "init") {
        newSession = msg.session_id || newSession;
        onEvent("DEBUG", "AGENT", `Sessão Claude ${newSession} · modelo ${msg.model || "padrão"} · MCP: ${(msg.mcp_servers || []).map((s) => `${s.name}(${s.status})`).join(", ") || "nenhum"}`);
      } else if (msg.type === "assistant") {
        for (const block of msg.message?.content || []) {
          if (block.type === "text" && block.text?.trim()) onEvent("INFO", "AGENT_TEXT", block.text.trim());
          if (block.type === "tool_use") onEvent("DEBUG", "TOOL", describeTool(block));
        }
      } else if (msg.type === "result") {
        result = msg.result || "";
        isError = Boolean(msg.is_error) || msg.subtype !== "success";
        cost = msg.total_cost_usd ?? null;
        turns = msg.num_turns ?? null;
        newSession = msg.session_id || newSession;
        clearTimeout(afterResult);
        afterResult = setTimeout(() => {
          onEvent("WARN", "AGENT", "Claude já entregou o resultado mas o processo não terminou; encerrando-o para seguir.");
          stop.abort();
        }, config.claudeExitGraceMs ?? 120_000);
      }
    },
  }).finally(() => { clearTimeout(afterResult); signal?.removeEventListener("abort", forward); });
  if (res.code !== 0 && !result) {
    throw new Error(`Claude Code saiu com código ${res.code}: ${(res.stderr || "").trim().slice(-1500)}`);
  }
  return { result, sessionId: newSession, isError, cost, turns };
}

function describeTool(block) {
  const input = block.input || {};
  const detail = input.command || input.file_path || input.path || input.pattern || input.url || input.description || "";
  return `🔧 ${block.name}${detail ? `: ${String(detail).slice(0, 300)}` : ""}`;
}
