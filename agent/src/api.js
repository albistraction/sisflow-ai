import { apiBase } from "./config.js";

export class ApiError extends Error {
  constructor(status, code, details = []) {
    super(`${status} ${code}${details.length ? `: ${details.slice(0, 10).join("; ")}` : ""}`);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function createClient(config) {
  if (!config.token) throw new Error("Token ausente. Gere um em SisFlow → Esteira de IA → Tokens e rode sisflow-agent login.");
  const base = `${apiBase(config)}/agent/v1`;

  async function request(method, path, body, { timeoutMs = 30_000 } = {}) {
    let lastError;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const res = await fetch(`${base}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${config.token}`,
            "Content-Type": "application/json",
            "X-Sisflow-Runner": config.runnerName,
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (res.status === 204) return null;
        const text = await res.text();
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { /* non json */ }
        if (!res.ok) {
          const err = new ApiError(res.status, json?.code || text.slice(0, 200) || res.statusText, Array.isArray(json?.details) ? json.details : []);
          if (res.status >= 500 && res.status !== 502 && attempt < 3) { lastError = err; await sleep(1000 * 2 ** attempt); continue; }
          throw err;
        }
        return json;
      } catch (e) {
        if (e instanceof ApiError) throw e;
        lastError = e; // network error / timeout: retry with backoff
        await sleep(1000 * 2 ** attempt);
      }
    }
    throw lastError;
  }

  return {
    me: () => request("GET", "/me"),
    claim: (host) => request("POST", "/runs/claim", { host }),
    myRuns: (limit = 20) => request("GET", `/runs?limit=${limit}`),
    start: (body) => request("POST", "/runs", body),
    workflows: () => request("GET", "/workflows"),
    workflow: (id) => request("GET", `/workflows/${id}`),
    createWorkflow: (body) => request("POST", "/workflows", body),
    updateWorkflow: (id, body) => request("PUT", `/workflows/${id}`, body),
    adoConnections: () => request("GET", "/ado/connections"),
    adoWorkItems: (id, top = 30) => request("GET", `/ado/connections/${id}/work-items?top=${top}`),
    run: (id) => request("GET", `/runs/${id}`),
    workItem: (id, ref) => request("GET", `/runs/${id}/work-items?ref=${encodeURIComponent(ref)}`),
    heartbeat: (id) => request("POST", `/runs/${id}/heartbeat`),
    events: (id, events) => request("POST", `/runs/${id}/events`, { events }),
    step: (id, index, status, summary) => request("POST", `/runs/${id}/steps/${index}`, { status, summary: summary?.slice(0, 8000) }),
    approval: (id, message) => request("POST", `/runs/${id}/approval`, { message }),
    comment: (id, markdown) => request("POST", `/runs/${id}/comment`, { markdown: markdown.slice(0, 8000) }),
    state: (id, state) => request("POST", `/runs/${id}/state`, { state }),
    pullRequest: (id, body) => request("POST", `/runs/${id}/pull-request`, body),
    result: (id, body) => request("POST", `/runs/${id}/result`, body),
    complete: (id, body) => request("POST", `/runs/${id}/complete`, body),
    prChecks: (id, snapshot) => request("POST", `/runs/${id}/pr-checks`, snapshot),
    ask: (id, question) => request("POST", `/runs/${id}/questions`, { question }),
    question: (id, questionId) => request("GET", `/runs/${id}/questions/${questionId}`),
    scan: (repos) => request("POST", "/repos/scan", { repos }),
    repos: () => request("GET", "/repos"),
    claimCommand: (hosts) => request("POST", "/commands/claim", { hosts }),
    commandResult: (id, body) => request("POST", `/commands/${id}/result`, body),
    hello: (body) => request("POST", "/runner/hello", body),
    runners: () => request("GET", "/runners"),
    diff: (id, body) => request("POST", `/runs/${id}/diff`, body),
    remoteAccess: () => request("GET", "/remote-access"),
    createTicket: (body) => request("POST", "/tickets", body),
    // Knowledge base
    kbResolve: (repo) => request("GET", `/kb/resolve?repo=${encodeURIComponent(repo)}`),
    kbSpaces: () => request("GET", "/kb/spaces"),
    kbDocuments: (projectId) => request("GET", `/kb/projects/${projectId}/documents`),
    kbDocument: (projectId, path) => request("GET", `/kb/projects/${projectId}/document?path=${encodeURIComponent(path)}`),
    kbWrite: (projectId, body) => request("PUT", `/kb/projects/${projectId}/document`, body),
    kbSearch: (q, projectId, limit = 20) => request("GET", `/kb/search?q=${encodeURIComponent(q)}&limit=${limit}${projectId ? `&projectId=${projectId}` : ""}`),
    kbSync: (projectId, body) => request("POST", `/kb/projects/${projectId}/sync`, body, { timeoutMs: 300_000 }),
    kbPending: (projectId) => request("GET", `/kb/projects/${projectId}/pending`),
    kbAck: (projectId, items) => request("POST", `/kb/projects/${projectId}/pending/ack`, { items }),
    kbUploadSchema: (projectId, schema) => request("POST", `/kb/projects/${projectId}/schemas`, schema, { timeoutMs: 300_000 }),
    kbSchemas: (projectId) => request("GET", `/kb/projects/${projectId}/schemas`),
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
