import { apiBase } from "./config.js";

export class ApiError extends Error {
  constructor(status, code) {
    super(`${status} ${code}`);
    this.status = status;
    this.code = code;
  }
}

export function createClient(config) {
  if (!config.token) throw new Error("Token ausente. Gere um em SisFlow → Esteira de IA → Tokens e rode sisflow-agent login.");
  const base = `${apiBase(config)}/agent/v1`;

  async function request(method, path, body) {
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
          signal: AbortSignal.timeout(30_000),
        });
        if (res.status === 204) return null;
        const text = await res.text();
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { /* non json */ }
        if (!res.ok) {
          const err = new ApiError(res.status, json?.code || text.slice(0, 200) || res.statusText);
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
    diff: (id, body) => request("POST", `/runs/${id}/diff`, body),
    remoteAccess: () => request("GET", "/remote-access"),
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
