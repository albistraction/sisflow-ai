import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
// Never let a test persist into the real ~/.sisflow/agent.json.
process.env.SISFLOW_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "sf-home-"));
const { createClient } = await import("../src/api.js");
const { executeRun } = await import("../src/executor.js");
const { render } = await import("../src/template.js");

const here = path.dirname(fileURLToPath(import.meta.url));
const g = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

test("render keeps unknown placeholders", () => {
  assert.equal(render("{key}: {title} {nope}", { key: "AB#1", title: "X" }), "AB#1: X {nope}");
});

test("executes a full workflow against a fake SisFlow API", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sisflow-agent-"));
  const origin = path.join(tmp, "origin.git");
  const clone = path.join(tmp, "app");
  execFileSync("git", ["init", "--bare", "-b", "main", origin]);
  execFileSync("git", ["clone", origin, clone], { stdio: "ignore" });
  g(clone, "config", "user.email", "t@t"); g(clone, "config", "user.name", "t");
  fs.writeFileSync(path.join(clone, "README.md"), "x\n");
  g(clone, "add", "."); g(clone, "commit", "-m", "init"); g(clone, "push", "origin", "main");

  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const json = body ? JSON.parse(body) : null;
      calls.push({ method: req.method, url: req.url, json, auth: req.headers.authorization });
      res.setHeader("Content-Type", "application/json");
      if (req.url.endsWith("/heartbeat")) return res.end(JSON.stringify({ status: "RUNNING", approved: true }));
      if (req.url.endsWith("/pull-request")) return res.end(JSON.stringify({ url: "https://dev.azure.com/acme/p/_git/app/pullrequest/7" }));
      if (req.url.endsWith("/state")) return res.end(JSON.stringify({ applied: true, state: json.state }));
      if (req.url.endsWith("/events") || req.url.endsWith("/comment")) { res.statusCode = 204; return res.end(); }
      res.end(JSON.stringify({ status: "RUNNING" }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const config = {
    url: `http://127.0.0.1:${server.address().port}`, token: "sfa_test", runnerName: "test",
    repos: { app: clone }, worktreesDir: path.join(tmp, "wt"), keepWorktrees: false, allowShell: true,
    claudePath: process.execPath, claudeArgs: [path.join(here, "fake-claude.js")],
  };
  const run = {
    id: "11111111-2222-3333-4444-555555555555", itemKey: "AB#42", title: "Nova feature", source: "ADO", adoWorkItemId: 42,
    repository: "app", baseBranch: "main", branchName: "ai/ab42-nova-feature", taskContext: "# AB#42", runUrl: "http://x/run",
    ado: { canOpenPullRequest: true },
    workflow: { permissionMode: "acceptEdits", steps: [
      { type: "SET_STATE", name: "Ativar", state: "{active}" },
      { type: "AGENT", name: "Implementar", prompt: "faça {title}" },
      { type: "AGENT", name: "Revisar", prompt: "revise" },
      { type: "SHELL", name: "Teste", command: "git status --short" },
      { type: "GIT_COMMIT", name: "Commit", message: "{key}: {title}" },
      { type: "GIT_PUSH", name: "Push" },
      { type: "OPEN_PR", name: "PR", message: "{summary}" },
      { type: "COMMENT", name: "Comentar", message: "PR {prUrl}" },
      { type: "APPROVAL", name: "Aprovar" },
    ] },
  };
  const quiet = { log() {}, warn() {}, error: console.error };
  try {
    await executeRun(createClient(config), config, run, quiet);
  } finally {
    server.close();
  }

  const complete = calls.find((c) => c.url.endsWith("/complete"));
  assert.equal(complete.json.status, "SUCCEEDED", JSON.stringify(calls.filter((c) => c.json?.status === "FAILED"), null, 2));
  assert.equal(complete.json.pullRequestUrl, "https://dev.azure.com/acme/p/_git/app/pullrequest/7");
  assert.ok(calls.every((c) => c.auth === "Bearer sfa_test"));
  const stepStatuses = calls.filter((c) => /\/steps\/\d+$/.test(c.url) && c.json.status !== "STARTED").map((c) => c.json.status);
  assert.deepEqual(stepStatuses, Array(9).fill("SUCCEEDED"));
  const pr = calls.find((c) => c.url.endsWith("/pull-request")).json;
  assert.equal(pr.sourceBranch, "ai/ab42-nova-feature");
  assert.match(pr.description, /Resumo: feito \(resume\)/);
  assert.match(calls.find((c) => c.url.endsWith("/comment")).json.markdown, /pullrequest\/7/);
  // Branch pushed with the agent's change and the ADO link in the commit message.
  const log = g(origin, "log", "-1", "--format=%B", "ai/ab42-nova-feature");
  assert.match(log, /AB#42: Nova feature/);
  assert.equal(g(origin, "show", "ai/ab42-nova-feature:feature.txt"), "implemented");
  assert.equal(fs.readdirSync(path.join(tmp, "wt", "app")).length, 0, "worktree removed after success");
});

test("a retry continues from the failed step, reusing the previous worktree", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sisflow-resume-"));
  const origin = path.join(tmp, "origin.git");
  const clone = path.join(tmp, "app");
  execFileSync("git", ["init", "--bare", "-b", "main", origin]);
  execFileSync("git", ["clone", origin, clone], { stdio: "ignore" });
  g(clone, "config", "user.email", "t@t"); g(clone, "config", "user.name", "t");
  fs.writeFileSync(path.join(clone, "README.md"), "x\n");
  g(clone, "add", "."); g(clone, "commit", "-m", "init"); g(clone, "push", "origin", "main");

  let prFails = true;
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const json = body ? JSON.parse(body) : null;
      calls.push({ url: req.url, json });
      res.setHeader("Content-Type", "application/json");
      if (req.url.endsWith("/pull-request")) {
        if (prFails) { res.statusCode = 502; return res.end(JSON.stringify({ code: "ADO_ERROR", message: "sem permissão" })); }
        return res.end(JSON.stringify({ url: "https://dev.azure.com/acme/p/_git/app/pullrequest/9" }));
      }
      if (req.url.endsWith("/events")) { res.statusCode = 204; return res.end(); }
      res.end(JSON.stringify({ status: "RUNNING" }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const config = {
    url: `http://127.0.0.1:${server.address().port}`, token: "sfa_test", runnerName: "test",
    repos: { app: clone }, worktreesDir: path.join(tmp, "wt"), keepWorktrees: false,
    claudePath: process.execPath, claudeArgs: [path.join(here, "fake-claude.js")],
  };
  const steps = [
    { type: "AGENT", name: "Implementar", prompt: "faça" },
    { type: "GIT_COMMIT", name: "Commit" },
    { type: "GIT_PUSH", name: "Push" },
    { type: "OPEN_PR", name: "PR" },
  ];
  const first = { id: "aaaaaaaa-0000-0000-0000-000000000001", itemKey: "AB#7", title: "T", source: "ADO", repository: "app",
    baseBranch: "main", branchName: "ai/ab7-t", taskContext: "#", runUrl: "http://x", ado: { canOpenPullRequest: true }, workflow: { steps } };
  const quiet = { log() {}, warn() {}, error() {} };
  try {
    await executeRun(createClient(config), config, first, quiet);
    assert.equal(calls.find((c) => c.url.endsWith("/complete")).json.status, "FAILED");
    const session = calls.find((c) => c.url.endsWith("/result") && c.json.agentSessionId)?.json.agentSessionId;
    assert.ok(session, "runner reports the Claude session id");

    calls.length = 0;
    prFails = false;
    await executeRun(createClient(config), config, { ...first, id: "bbbbbbbb-0000-0000-0000-000000000002",
      workspaceKey: first.id, resumeFromStep: 3, agentSessionId: session, resultSummary: "feito antes" }, quiet);
  } finally {
    server.close();
  }
  const complete = calls.find((c) => c.url.endsWith("/complete"));
  assert.equal(complete.json.status, "SUCCEEDED", JSON.stringify(complete.json));
  assert.equal(complete.json.pullRequestUrl, "https://dev.azure.com/acme/p/_git/app/pullrequest/9");
  const touched = calls.filter((c) => /\/steps\/\d+$/.test(c.url)).map((c) => Number(c.url.split("/").pop()));
  assert.deepEqual([...new Set(touched)], [3], "only the failed step runs again");
  assert.equal(calls.find((c) => c.url.endsWith("/pull-request")).json.description, "feito antes");
});

test("PR on the runner: GitHub MCP first, and a clear failure when there is no MCP nor gh", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sisflow-mcp-pr-"));
  const origin = path.join(tmp, "origin.git");
  const clone = path.join(tmp, "app");
  execFileSync("git", ["init", "--bare", "-b", "main", origin]);
  execFileSync("git", ["clone", origin, clone], { stdio: "ignore" });
  g(clone, "config", "user.email", "t@t"); g(clone, "config", "user.name", "t");
  fs.writeFileSync(path.join(clone, "README.md"), "x\n");
  g(clone, "add", "."); g(clone, "commit", "-m", "init"); g(clone, "push", "origin", "main");
  g(clone, "push", "origin", "main:refs/heads/ai/x"); // branch already on origin (resume straight into the PR step)

  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      calls.push({ url: req.url, json: body ? JSON.parse(body) : null });
      res.setHeader("Content-Type", "application/json");
      if (req.url.endsWith("/events")) { res.statusCode = 204; return res.end(); }
      if (req.url.endsWith("/pull-request")) { res.statusCode = 404; return res.end(JSON.stringify({ code: "GITHUB_NOT_FOUND: o token não enxerga o repositório" })); }
      res.end(JSON.stringify({ status: "RUNNING" }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const config = {
    url: `http://127.0.0.1:${server.address().port}`, token: "sfa_test", runnerName: "test",
    repos: { app: clone }, worktreesDir: path.join(tmp, "wt"), keepWorktrees: false,
    claudePath: process.execPath, claudeArgs: [path.join(here, "fake-claude.js")],
  };
  const repositoryInfo = { provider: "GITHUB_ENTERPRISE", host: "ghe.example.com", owner: "acme", name: "app", pullRequestVia: "RUNNER" };
  const base = { itemKey: "SF-1", title: "T", source: "SISFLOW", repository: "app", baseBranch: "main", branchName: "ai/x",
    taskContext: "#", runUrl: "http://x", repositoryInfo, resumeFromStep: 0 };
  const steps = [{ type: "OPEN_PR", name: "PR" }];
  const quiet = { log() {}, warn() {}, error() {} };
  try {
    // Hide gh without touching PATH (on Linux gh and git share /usr/bin).
    process.env.SISFLOW_NO_GH = "1";
    // With a GitHub MCP declared in the workflow → the agent opens it through the MCP.
    await executeRun(createClient(config), config, { ...base, id: "cccccccc-0000-0000-0000-000000000003",
      workflow: { steps, mcpServers: { github: { type: "stdio", command: "none" } } } }, quiet);
    let done = calls.find((c) => c.url.endsWith("/complete"));
    assert.equal(done.json.status, "SUCCEEDED", JSON.stringify(done.json));
    assert.equal(calls.find((c) => c.url.endsWith("/result") && c.json.pullRequestUrl)?.json.pullRequestUrl, "https://github.com/acme/app/pull/42");

    // No MCP and no gh on PATH → fails saying what to configure.
    calls.length = 0;
    await executeRun(createClient(config), config, { ...base, id: "dddddddd-0000-0000-0000-000000000004", workflow: { steps } }, quiet);
    done = calls.find((c) => c.url.endsWith("/complete"));
    assert.equal(done.json.status, "FAILED");
    assert.match(done.json.error, /Contas Git.*MCP do GitHub.*gh auth login/s);

    // The server's token cannot see the repository (the fake API answers 404): the runner opens the PR itself.
    const viaServer = { ...repositoryInfo, pullRequestVia: "SERVER" };
    calls.length = 0;
    await executeRun(createClient(config), config, { ...base, repositoryInfo: viaServer, id: "dddddddd-0000-0000-0000-000000000005",
      workflow: { steps, mcpServers: { github: { type: "stdio", command: "none" } } } }, quiet);
    done = calls.find((c) => c.url.endsWith("/complete"));
    assert.equal(done.json.status, "SUCCEEDED", JSON.stringify(done.json));
    assert.ok(calls.some((c) => c.url.endsWith("/pull-request")), "the server is tried first");
    assert.equal(calls.find((c) => c.url.endsWith("/result") && c.json.pullRequestUrl)?.json.pullRequestUrl, "https://github.com/acme/app/pull/42");

    // Neither the server nor this machine can: the error carries both reasons.
    calls.length = 0;
    await executeRun(createClient(config), config, { ...base, repositoryInfo: viaServer, id: "dddddddd-0000-0000-0000-000000000006", workflow: { steps } }, quiet);
    done = calls.find((c) => c.url.endsWith("/complete"));
    assert.equal(done.json.status, "FAILED");
    assert.match(done.json.error, /GITHUB_NOT_FOUND[\s\S]*A partir desta máquina também não deu/);
  } finally {
    delete process.env.SISFLOW_NO_GH;
    server.close();
  }
});

test("PR_CHECKS follows the pull request pipeline: reports it, fails the run when it fails, skips when there is none", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sisflow-checks-"));
  const origin = path.join(tmp, "origin.git");
  const clone = path.join(tmp, "app");
  execFileSync("git", ["init", "--bare", "-b", "main", origin]);
  execFileSync("git", ["clone", origin, clone], { stdio: "ignore" });
  g(clone, "config", "user.email", "t@t"); g(clone, "config", "user.name", "t");
  fs.writeFileSync(path.join(clone, "README.md"), "x\n");
  g(clone, "add", "."); g(clone, "commit", "-m", "init"); g(clone, "push", "origin", "main");

  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      calls.push({ url: req.url, json: body ? JSON.parse(body) : null });
      res.setHeader("Content-Type", "application/json");
      if (req.url.endsWith("/events")) { res.statusCode = 204; return res.end(); }
      res.end(JSON.stringify({ status: "RUNNING" }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const stage = (name, status) => ({ name, status });
  const snap = (status, stages) => ({ provider: "GITHUB", url: "https://github.com/acme/app/pull/5", status, pipelines: stages ? [{ name: "CI", status, stages }] : [] });
  const config = {
    url: `http://127.0.0.1:${server.address().port}`, token: "sfa_test", runnerName: "test",
    repos: { app: clone }, worktreesDir: path.join(tmp, "wt"), keepWorktrees: false, prChecksPollMs: 5, prChecksGraceMs: 20,
  };
  const base = { itemKey: "SF-2", title: "T", source: "SISFLOW", repository: "app", baseBranch: "main", branchName: "ai/checks",
    taskContext: "#", runUrl: "http://x", pullRequestUrl: "https://github.com/acme/app/pull/5",
    workflow: { steps: [{ type: "PR_CHECKS", name: "Pipeline", timeoutMinutes: 1 }] } };
  const quiet = { log() {}, warn() {}, error() {} };
  const runWith = async (id, sequence) => {
    calls.length = 0;
    let i = 0;
    await executeRun(createClient(config), { ...config, fetchPrChecks: async () => sequence[Math.min(i++, sequence.length - 1)] }, { ...base, id }, quiet);
    return { done: calls.find((c) => c.url.endsWith("/complete")).json, reported: calls.filter((c) => c.url.endsWith("/pr-checks")).map((c) => c.json.status),
      step: calls.filter((c) => /\/steps\/0$/.test(c.url)).map((c) => c.json.status) };
  };
  try {
    // Running, then green: every snapshot is reported and the step succeeds.
    let r = await runWith("eeeeeeee-0000-0000-0000-000000000005", [snap("RUNNING", [stage("build", "RUNNING")]), snap("SUCCESS", [stage("build", "SUCCESS")])]);
    assert.equal(r.done.status, "SUCCEEDED", JSON.stringify(r.done));
    assert.deepEqual(r.reported, ["RUNNING", "SUCCESS"]);
    // Red: the step and the run fail, naming the stage.
    r = await runWith("eeeeeeee-0000-0000-0000-000000000006", [snap("FAILED", [stage("build", "SUCCESS"), stage("test", "FAILED")])]);
    assert.equal(r.done.status, "FAILED");
    assert.match(r.done.error, /Pipeline do PR falhou[\s\S]*✖ test/);
    // No pipeline after the grace period: skipped, the run still succeeds.
    r = await runWith("eeeeeeee-0000-0000-0000-000000000007", [snap("NONE")]);
    assert.equal(r.done.status, "SUCCEEDED");
    assert.deepEqual(r.step, ["STARTED", "SKIPPED"]);
    // The runner cannot read it (no gh/az): skipped with the reason, not a failed run.
    calls.length = 0;
    await executeRun(createClient(config), { ...config, fetchPrChecks: async () => { throw new Error("gh não encontrado"); } }, { ...base, id: "eeeeeeee-0000-0000-0000-000000000008" }, quiet);
    assert.equal(calls.find((c) => c.url.endsWith("/complete")).json.status, "SUCCEEDED");
    assert.match(calls.find((c) => /\/steps\/0$/.test(c.url) && c.json.status === "SKIPPED").json.summary, /gh não encontrado/);
  } finally {
    server.close();
  }
});

test("the project's commit convention wins over the workflow's, and PR instructions shape the description", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sisflow-writing-"));
  const origin = path.join(tmp, "origin.git");
  const clone = path.join(tmp, "app");
  execFileSync("git", ["init", "--bare", "-b", "main", origin]);
  execFileSync("git", ["clone", origin, clone], { stdio: "ignore" });
  g(clone, "config", "user.email", "t@t"); g(clone, "config", "user.name", "t");
  fs.writeFileSync(path.join(clone, "CONTRIBUTING.md"), "# Contribuindo\n\nUsamos Conventional Commits: tipo(escopo): resumo.\n");
  g(clone, "add", "."); g(clone, "commit", "-m", "init"); g(clone, "push", "origin", "main");

  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      calls.push({ url: req.url, json: body ? JSON.parse(body) : null });
      res.setHeader("Content-Type", "application/json");
      if (req.url.endsWith("/events")) { res.statusCode = 204; return res.end(); }
      if (req.url.endsWith("/pull-request")) return res.end(JSON.stringify({ url: "https://github.com/acme/app/pull/7" }));
      res.end(JSON.stringify({ status: "RUNNING" }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const config = {
    url: `http://127.0.0.1:${server.address().port}`, token: "sfa_test", runnerName: "test",
    repos: { app: clone }, worktreesDir: path.join(tmp, "wt"), keepWorktrees: false,
    claudePath: process.execPath, claudeArgs: [path.join(here, "fake-claude.js")],
  };
  const run = { id: "eeeeeeee-0000-0000-0000-000000000007", itemKey: "AB#77", title: "T", source: "SISFLOW", repository: "app", baseBranch: "main",
    branchName: "ai/y", taskContext: "#", runUrl: "http://x", resumeFromStep: 0,
    repositoryInfo: { provider: "GITHUB", host: "github.com", owner: "acme", name: "app", pullRequestVia: "SERVER" },
    workflow: { steps: [{ type: "AGENT", name: "Implementar", prompt: "faça" }, { type: "GIT_COMMIT", name: "Commit", message: "{key}: {title}" },
      { type: "GIT_PUSH", name: "Push" }, { type: "OPEN_PR", name: "PR", prompt: "liste os riscos" }] } };
  try {
    await executeRun(createClient(config), config, run, { log() {}, warn() {}, error() {} });
    const done = calls.find((c) => c.url.endsWith("/complete"));
    assert.equal(done.json.status, "SUCCEEDED", JSON.stringify(done.json));
    // Written by the agent from the project's convention (code fence stripped), not the workflow's "{key}: {title}".
    assert.equal(g(origin, "log", "-1", "--format=%B", "ai/y"), "feat(card): segue o padrão do projeto\n\nRefs: AB#77");
    assert.match(calls.find((c) => c.url.endsWith("/pull-request")).json.description, /^## O que mudou\nRiscos: nenhum/);
  } finally {
    server.close();
  }
});

test("a step with newSession starts a fresh Claude session with the card context", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sisflow-session-"));
  const clone = path.join(tmp, "app");
  execFileSync("git", ["init", "-b", "main", clone], { stdio: "ignore" });
  g(clone, "config", "user.email", "t@t"); g(clone, "config", "user.name", "t");
  fs.writeFileSync(path.join(clone, "README.md"), "x\n");
  g(clone, "add", "."); g(clone, "commit", "-m", "init");

  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      calls.push({ url: req.url, json: body ? JSON.parse(body) : null });
      res.setHeader("Content-Type", "application/json");
      if (req.url.endsWith("/events")) { res.statusCode = 204; return res.end(); }
      res.end(JSON.stringify({ status: "RUNNING", approved: true }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const config = {
    url: `http://127.0.0.1:${server.address().port}`, token: "sfa_test", runnerName: "test",
    repos: { app: clone }, worktreesDir: path.join(tmp, "wt"), keepWorktrees: false,
    claudePath: process.execPath, claudeArgs: [path.join(here, "fake-claude.js")],
  };
  const run = { id: "11111111-2222-3333-4444-777777777777", itemKey: "SF-9", title: "Sessões", source: "SISFLOW", repository: "app",
    baseBranch: "main", branchName: "ai/sf9", taskContext: "# SF-9", runUrl: "http://x", resumeFromStep: 0,
    workflow: { steps: [
      { type: "AGENT", name: "Planejar", prompt: "planeje" },
      { type: "AGENT", name: "Implementar", prompt: "implemente", newSession: true },
      { type: "AGENT", name: "Ajustar", prompt: "ajuste" },
    ] } };
  try {
    await executeRun(createClient(config), config, run, { log() {}, warn() {}, error: console.error });
  } finally {
    server.close();
  }
  const summary = (i) => calls.find((c) => c.url.endsWith(`/steps/${i}`) && c.json.status === "SUCCEEDED")?.json.summary || "";
  assert.match(summary(0), /\(novo\) com-contexto/);
  assert.match(summary(1), /\(novo\) com-contexto/, "fresh session: no --resume, card context sent again");
  assert.match(summary(2), /\(resume\)/, "the next step continues the session the fresh step started");
});

test("a FOLDER_ACCESS step opens the folder to the Claude steps after it", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sisflow-folder-"));
  const clone = path.join(tmp, "app");
  execFileSync("git", ["init", "-b", "main", clone], { stdio: "ignore" });
  g(clone, "config", "user.email", "t@t"); g(clone, "config", "user.name", "t");
  fs.writeFileSync(path.join(clone, "README.md"), "x\n");
  g(clone, "add", "."); g(clone, "commit", "-m", "init");
  const home = os.homedir();

  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      calls.push({ url: req.url, json: body ? JSON.parse(body) : null });
      res.setHeader("Content-Type", "application/json");
      if (req.url.endsWith("/events")) { res.statusCode = 204; return res.end(); }
      res.end(JSON.stringify({ status: "RUNNING", approved: true }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const config = {
    url: `http://127.0.0.1:${server.address().port}`, token: "sfa_test", runnerName: "test",
    repos: { app: clone }, worktreesDir: path.join(tmp, "wt"), keepWorktrees: false,
    claudePath: process.execPath, claudeArgs: [path.join(here, "fake-claude.js")],
  };
  const run = { id: "11111111-2222-3333-4444-888888888888", itemKey: "SF-10", title: "Pasta", source: "SISFLOW", repository: "app",
    baseBranch: "main", branchName: "ai/sf10", taskContext: "# SF-10", runUrl: "http://x", resumeFromStep: 0,
    workflow: { steps: [
      { type: "AGENT", name: "Antes", prompt: "antes" },
      { type: "FOLDER_ACCESS", name: "Liberar pasta", folder: "HOME" },
      { type: "AGENT", name: "Depois", prompt: "depois" },
    ] } };
  try {
    await executeRun(createClient(config), config, run, { log() {}, warn() {}, error: console.error });
  } finally {
    server.close();
  }
  const summary = (i) => calls.find((c) => c.url.endsWith(`/steps/${i}`) && c.json.status === "SUCCEEDED")?.json.summary || "";
  assert.doesNotMatch(summary(0), /add-dir/, "nothing outside the worktree before the step");
  assert.match(summary(1), new RegExp(home.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")));
  assert.match(summary(2), /add-dir=.+ no-prompt/, "the folder goes to --add-dir and the prompt names it");
});

test("a workflow without worktree runs in an empty folder, with no repository nor branch", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sisflow-scratch-"));
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      calls.push({ url: req.url, json: body ? JSON.parse(body) : null });
      res.setHeader("Content-Type", "application/json");
      if (req.url.endsWith("/events")) { res.statusCode = 204; return res.end(); }
      res.end(JSON.stringify({ status: "RUNNING", approved: true }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const config = {
    url: `http://127.0.0.1:${server.address().port}`, token: "sfa_test", runnerName: "test",
    repos: {}, worktreesDir: path.join(tmp, "wt"), keepWorktrees: true,
    claudePath: process.execPath, claudeArgs: [path.join(here, "fake-claude.js")],
  };
  const base = { itemKey: "AB#7", title: "Testar", source: "ADO", adoWorkItemId: 7, branchName: "feature/ab7", taskContext: "# AB#7", runUrl: "http://x" };
  try {
    await executeRun(createClient(config), config, { ...base, id: "11111111-2222-3333-4444-999999999999",
      workflow: { useWorktree: false, steps: [{ type: "AGENT", name: "Testar", prompt: "teste" }] } }, { log() {}, warn() {}, error() {} });
    const dir = path.join(tmp, "wt", "_sem-branch", "AB-7-11111111");
    assert.ok(fs.existsSync(path.join(dir, "feature.txt")), "Claude worked in the scratch folder");
    assert.ok(!fs.existsSync(path.join(dir, ".git")), "no git in the scratch folder");
    assert.ok(calls.some((c) => c.url.includes("/complete") && c.json.status === "SUCCEEDED"));
    assert.ok(!calls.some((c) => c.url.endsWith("/diff")), "no diff to upload");

    calls.length = 0;
    await executeRun(createClient(config), config, { ...base, id: "11111111-2222-3333-4444-aaaaaaaaaaaa",
      workflow: { useWorktree: false, steps: [{ type: "GIT_COMMIT", name: "Commit" }] } }, { log() {}, warn() {}, error() {} });
    const done = calls.find((c) => c.url.includes("/complete"));
    assert.equal(done.json.status, "FAILED");
    assert.match(done.json.error, /precisa de uma branch/);
  } finally {
    server.close();
  }
});
