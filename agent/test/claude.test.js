import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mcpServerNames } from "../src/claude.js";

test("allowAllMcp finds the servers of the run, the user and the repository", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sisflow-mcp-"));
  const home = path.join(tmp, "home");
  const cwd = path.join(tmp, "worktree");
  fs.mkdirSync(home); fs.mkdirSync(cwd);
  const runConfig = path.join(tmp, "run.json");
  fs.writeFileSync(runConfig, JSON.stringify({ mcpServers: { sisflow: {}, github: {} } }));
  fs.writeFileSync(path.join(cwd, ".mcp.json"), JSON.stringify({ mcpServers: { "edocs-monitor": {} } }));
  fs.writeFileSync(path.join(home, ".claude.json"), JSON.stringify({
    mcpServers: { ado: {}, "bad name; rm -rf": {} },
    projects: { "C:/Senior/snr-sde-fontes": { mcpServers: { playwright: {} } }, "C:/outro": {} },
  }));
  assert.deepEqual(mcpServerNames({ cwd, mcpConfig: runConfig, home, extra: "plugin_x, outro" }),
    ["ado", "edocs-monitor", "github", "outro", "playwright", "plugin_x", "sisflow"]);
  // Missing or broken files are not an error.
  fs.writeFileSync(path.join(home, ".claude.json"), "{ not json");
  assert.deepEqual(mcpServerNames({ cwd: path.join(tmp, "nope"), home }), []);
});

test("the workflow option turns the SisFlow MCP server off", async () => {
  const { writeMcpConfig } = await import("../src/claude.js");
  const servers = (file) => { const s = JSON.parse(fs.readFileSync(file, "utf8")).mcpServers; fs.unlinkSync(file); return Object.keys(s).sort(); };
  assert.deepEqual(servers(writeMcpConfig("run-a", { mcpServers: { playwright: {} } })), ["playwright", "sisflow"]);
  assert.deepEqual(servers(writeMcpConfig("run-b", { sisflowMcp: true })), ["sisflow"]);
  assert.deepEqual(servers(writeMcpConfig("run-c", { sisflowMcp: false, mcpServers: { playwright: {}, sisflow: {} } })), ["playwright"]);
});

test("{id} and {workItemId} resolve for Azure cards, however the run was started", async () => {
  const { runVars } = await import("../src/template.js");
  const { render } = await import("../src/template.js");
  const v = (run) => runVars({ title: "T", branchName: "b", runUrl: "u", ...run }, {});
  assert.equal(render("AB#{id}", v({ itemKey: "AB#208174", adoWorkItemId: 208174 })), "AB#208174");
  // Card mirrored into SisFlow: the server sends the Azure id, and the AB# key carries it for older servers.
  assert.equal(render("AB#{id} / {workItemId}", v({ itemKey: "SDE-1754", azureWorkItemId: 67543 })), "AB#67543 / 67543");
  assert.equal(render("AB#{id}", v({ itemKey: "AB#67543" })), "AB#67543");
  // Not an Azure card: {id} is the number of its key and {workItemId} stays empty.
  assert.equal(render("{id}|{workItemId}|", v({ itemKey: "SF-45" })), "45||");
});
