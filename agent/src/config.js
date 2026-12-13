import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const CONFIG_DIR = process.env.SISFLOW_HOME || path.join(os.homedir(), ".sisflow");
export const CONFIG_FILE = path.join(CONFIG_DIR, "agent.json");
/** Resolved on every call so SISFLOW_HOME set later (tests, MCP children) is honored. */
const configDir = () => process.env.SISFLOW_HOME || path.join(os.homedir(), ".sisflow");
const configFile = () => path.join(configDir(), "agent.json");

const DEFAULTS = {
  url: "",
  token: "",
  repos: {},            // { "<host/owner/repo slug or legacy name>": "C:/path/to/clone" }
  scanRoots: [],        // folders searched for clones (filled by "repos scan")
  clonesDir: path.join(CONFIG_DIR, "repos"), // where missing repositories are cloned
  autoClone: true,      // clone a run's repository when no local clone is found
  reposDir: "",         // fallback: <reposDir>/<repository name>
  defaultRepo: "",      // used when the run has no repository
  worktreesDir: path.join(CONFIG_DIR, "worktrees"),
  keepWorktrees: false, // keep successful worktrees (failed ones are always kept for inspection)
  allowAllMcp: true,    // AGENT steps may use every MCP server configured on this machine (false: only what the workflow allows)
  mcpServers: "",       // extra MCP server names to allow that are not in ~/.claude.json or .mcp.json (plugins, connectors)
  allowShell: false,    // SHELL steps run arbitrary commands from the workflow: opt-in per machine
  pollSeconds: 10,
  concurrency: 0,       // runs at the same time: 0 = the limit set for this machine in the app (Máquinas); > 0 = local cap
  claudePath: "",       // override the Claude Code executable
  runnerName: os.hostname(),
  screenSharing: true,  // the runner's owner (or an admin) can view and control this screen from the app (WebRTC)
  browserPath: "",      // Edge/Chrome used to capture the screen (auto-detected)
};

export function loadConfig() {
  let file = {};
  try {
    file = JSON.parse(fs.readFileSync(configFile(), "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw new Error(`Não foi possível ler ${configFile()}: ${e.message}`);
  }
  const config = { ...DEFAULTS, ...file, repos: { ...(file.repos || {}) }, scanRoots: [...(file.scanRoots || [])] };
  if (process.env.SISFLOW_URL) config.url = process.env.SISFLOW_URL;
  if (process.env.SISFLOW_TOKEN) config.token = process.env.SISFLOW_TOKEN;
  config.url = (config.url || "").replace(/\/+$/, "");
  return config;
}

export function saveConfig(config) {
  if (!config.url && !config.token && fs.existsSync(configFile())) {
    // Never replace a configured runner with a config that lost its url/token (e.g. a partial in-memory object).
    const current = JSON.parse(fs.readFileSync(configFile(), "utf8"));
    if (current.url || current.token) throw new Error(`Recusando sobrescrever ${configFile()} sem url/token.`);
  }
  fs.mkdirSync(configDir(), { recursive: true });
  const { ...persisted } = config;
  fs.writeFileSync(configFile(), JSON.stringify(persisted, null, 2), { mode: 0o600 });
  try { fs.chmodSync(configFile(), 0o600); } catch { /* windows */ }
}

/** The API base: the app URL + /api (nginx routes /api/* to the ticket service). */
export function apiBase(config) {
  if (!config.url) throw new Error("SisFlow não configurado. Rode: sisflow-agent login --url https://seu-sisflow --token sfa_...");
  return /\/api$/.test(config.url) ? config.url : `${config.url}/api`;
}
