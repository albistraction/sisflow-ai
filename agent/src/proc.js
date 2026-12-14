import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** Runs a command without a shell. Resolves { code, stdout, stderr }. */
export function run(cmd, args, { cwd, input, timeoutMs = 10 * 60_000, env, onStdoutLine, signal, shell = false, exitGraceMs = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, shell, windowsHide: true });
    let stdout = "";
    let stderr = "";
    let buffer = "";
    let done = false;
    let exitTimer = null;
    const timer = setTimeout(() => { if (done) return; done = true; clearTimeout(exitTimer); child.kill(); reject(new Error(`Timeout após ${Math.round(timeoutMs / 60000)} min: ${cmd}`)); }, timeoutMs);
    const abort = () => child.kill();
    signal?.addEventListener("abort", abort, { once: true });
    child.stdout.on("data", (d) => {
      const s = d.toString();
      if (stdout.length < 5_000_000) stdout += s;
      if (onStdoutLine) {
        buffer += s;
        let i;
        while ((i = buffer.indexOf("\n")) >= 0) { onStdoutLine(buffer.slice(0, i)); buffer = buffer.slice(i + 1); }
      }
    });
    child.stderr.on("data", (d) => { if (stderr.length < 1_000_000) stderr += d.toString(); });
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(exitTimer);
      signal?.removeEventListener("abort", abort);
      if (buffer && onStdoutLine) onStdoutLine(buffer);
      resolve({ code, stdout, stderr });
    };
    child.on("error", (e) => { if (done) return; done = true; clearTimeout(timer); clearTimeout(exitTimer); reject(e); });
    // "close" waits for every holder of stdout/stderr. A program the command left running (a server the agent
    // restarted in the background) inherits them and keeps them open: then "close" never comes although the
    // command is over. After the exit, give the pipes a moment to drain and stop waiting for them.
    child.on("exit", (code) => {
      exitTimer = setTimeout(() => { child.stdout.destroy(); child.stderr.destroy(); finish(code); }, exitGraceMs);
    });
    child.on("close", (code) => finish(code));
    if (input !== undefined) child.stdin.end(input); else child.stdin.end();
  });
}

// The runner works unattended: git must fail with an error instead of popping up a username/password prompt.
const NO_PROMPT = { GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", GIT_ASKPASS: "", SSH_ASKPASS: "" };

/** Tokens saved in SisFlow (Git accounts), by host. Used by git (credential helper) and gh (GH_TOKEN). Never logged. */
const credentials = new Map();
export function setGitCredential(host, token) {
  if (host && token) credentials.set(String(host).toLowerCase(), token);
}
export function credentialFor(host) { return credentials.get(String(host || "").toLowerCase()); }

/** Env for git: for each host with a SisFlow token, replace the configured helpers with one that answers that token. */
function gitAuthEnv() {
  const env = {};
  let n = 0;
  [...credentials.keys()].forEach((host, i) => {
    const key = `credential.https://${host}.helper`;
    env[`SISFLOW_GIT_TOKEN_${i}`] = credentials.get(host);
    env[`GIT_CONFIG_KEY_${n}`] = key; env[`GIT_CONFIG_VALUE_${n++}`] = ""; // reset helpers (manager, gh...) for this host
    env[`GIT_CONFIG_KEY_${n}`] = key;
    env[`GIT_CONFIG_VALUE_${n++}`] = `!f() { echo username=x-access-token; echo "password=$SISFLOW_GIT_TOKEN_${i}"; }; f`;
  });
  if (n) env.GIT_CONFIG_COUNT = String(n);
  return env;
}

/**
 * What git said went wrong: progress lines ("Updating files: 37% (12868/34776)") are dropped and the end of the
 * output is kept, because the reason comes last and a big checkout prints thousands of progress lines first.
 */
export function gitErrorDetail(output, max = 1500) {
  const lines = String(output || "").split(/\r\n|\r|\n/).map((l) => l.trimEnd())
    .filter((l) => l && !/^(remote: )?[A-Za-z ]+:\s+\d+% \(\d+\/\d+\)/.test(l));
  const text = lines.join("\n").trim();
  return text.length <= max ? text : "…" + text.slice(-max);
}

export async function git(cwd, args, opts = {}) {
  // Windows: repositories with deep trees pass the 260-character path limit inside a worktree.
  const pre = process.platform === "win32" ? ["-c", "core.longpaths=true"] : [];
  const res = await run("git", [...pre, ...args], { cwd, ...opts, env: { ...NO_PROMPT, ...gitAuthEnv(), ...opts.env } });
  if (res.code !== 0) {
    const detail = gitErrorDetail(res.stderr || res.stdout);
    const auth = /terminal prompts disabled|could not read Username|Authentication failed|credential/i.test(detail)
      ? "\n\nO git não tem credencial para este remote. Salve um token do GitHub em Esteira de IA → Configurar → Repositórios → Contas Git (o runner usa ele), ou rode \"gh auth login\"."
      : "";
    throw new Error(`git ${args.join(" ")} falhou: ${detail}${auth}`);
  }
  return res.stdout.trim();
}

/** Locates an executable on PATH (Windows aware). */
export function which(name) {
  try {
    const out = execFileSync(process.platform === "win32" ? "where" : "which", [name], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

/** Resolves how to launch Claude Code: { cmd, shell }. .cmd shims on Windows need a shell. */
export function resolveClaude(config) {
  const explicit = config.claudePath;
  const pre = Array.isArray(config.claudeArgs) ? config.claudeArgs : [];
  if (explicit) return { cmd: explicit, pre, shell: /\.(cmd|bat)$/i.test(explicit) };
  const found = which("claude");
  const exe = found.find((p) => /\.exe$/i.test(p)) || found.find((p) => !/\.(cmd|bat|ps1)$/i.test(p) && fs.existsSync(p) && path.extname(p) === "");
  if (exe) return { cmd: exe, pre, shell: false };
  const cmdShim = found.find((p) => /\.(cmd|bat)$/i.test(p));
  if (cmdShim) return { cmd: `"${cmdShim}"`, pre, shell: true };
  throw new Error("Claude Code não encontrado no PATH. Instale (https://claude.com/claude-code) ou defina claudePath no ~/.sisflow/agent.json.");
}
