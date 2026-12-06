import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
// Never let a test persist into the real ~/.sisflow.
process.env.SISFLOW_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "sf-home-"));
const { prepareWorktree, removeWorktree } = await import("../src/workspace.js");
const { handleWorkspaceCommand, findWorkspace, activeWorkspaces } = await import("../src/remote.js");

const g = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

test("the app browses, diffs, edits and commits a run's worktree through the runner", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sisflow-remote-"));
  const origin = path.join(tmp, "origin.git");
  const clone = path.join(tmp, "app");
  execFileSync("git", ["init", "--bare", "-b", "main", origin]);
  execFileSync("git", ["clone", origin, clone], { stdio: "ignore" });
  g(clone, "config", "user.email", "t@t"); g(clone, "config", "user.name", "t");
  fs.mkdirSync(path.join(clone, "src"));
  fs.writeFileSync(path.join(clone, "src", "a.txt"), "um\n");
  fs.writeFileSync(path.join(clone, "README.md"), "x\n");
  g(clone, "add", "."); g(clone, "commit", "-m", "init"); g(clone, "push", "origin", "main");

  const config = { repos: { app: clone }, worktreesDir: path.join(tmp, "wt") };
  const run = { id: "eeeeeeee-0000-0000-0000-000000000005", workspaceKey: "eeeeeeee-0000-0000-0000-000000000005", itemKey: "SF-9",
    repository: "app", baseBranch: "main", branchName: "ai/sf-9" };
  const ws = await prepareWorktree(config, run, () => {});
  assert.equal(findWorkspace(run.workspaceKey).dir, ws.dir, "worktree registered for the app");
  g(ws.dir, "config", "user.email", "t@t"); g(ws.dir, "config", "user.name", "t");
  fs.writeFileSync(path.join(ws.dir, "src", "a.txt"), "um\ndois\n");
  fs.writeFileSync(path.join(ws.dir, "novo.txt"), "novo\n");

  const diffs = [];
  const api = { diff: async (id, body) => diffs.push({ id, body }) };
  const cmd = (type, extra = {}) => handleWorkspaceCommand(api, { type, payload: { runId: run.id, workspaceKey: run.workspaceKey, itemKey: "SF-9", ...extra } }, () => {});

  const root = await cmd("WS_TREE");
  assert.deepEqual(root.entries.map((e) => `${e.type}:${e.name}:${e.status ?? ""}`), ["dir:src:M", "file:novo.txt:A", "file:README.md:"]);
  assert.equal((await cmd("WS_FILE", { path: "src/a.txt" })).content, "um\ndois\n");
  await assert.rejects(cmd("WS_FILE", { path: "../origin.git/HEAD" }), /fora do workspace/);
  await assert.rejects(cmd("WS_TREE", { path: ".git" }), /\.git/);

  const diff = await cmd("WS_DIFF");
  assert.deepEqual(diff.files.map((f) => `${f.status}:${f.path}:+${f.additions}-${f.deletions}`).sort(), ["A:novo.txt:+1-0", "M:src/a.txt:+1-0"]);
  assert.match(diff.patch, /\+dois/);

  activeWorkspaces.add(run.workspaceKey);
  await assert.rejects(cmd("WS_WRITE", { path: "x.txt", content: "x" }), /run trabalhando/);
  activeWorkspaces.delete(run.workspaceKey);

  await cmd("WS_WRITE", { path: "docs/nota.md", content: "editado no app\n" });
  assert.equal(fs.readFileSync(path.join(ws.dir, "docs", "nota.md"), "utf8"), "editado no app\n");
  const commit = await cmd("WS_COMMIT", { message: "SF-9: ajuste", push: true });
  assert.equal(commit.committed, true);
  assert.equal(commit.pushed, true);
  assert.equal(g(origin, "show", "ai/sf-9:docs/nota.md"), "editado no app");
  assert.ok(diffs.length >= 1 && diffs.at(-1).body.files.some((f) => f.path === "docs/nota.md"), "diff sent to the app");

  // Worktree removed (successful run): reads fall back to the branch, writes recreate the worktree.
  await removeWorktree(ws);
  const offline = await cmd("WS_TREE", { path: "docs" });
  assert.equal(offline.live, false);
  assert.deepEqual(offline.entries.map((e) => e.name), ["nota.md"]);
  assert.equal((await cmd("WS_FILE", { path: "src/a.txt" })).content, "um\ndois\n");
  assert.ok((await cmd("WS_DIFF")).files.length >= 3);
  await cmd("WS_WRITE", { path: "src/a.txt", content: "tres\n" });
  assert.equal(fs.readFileSync(path.join(ws.dir, "src", "a.txt"), "utf8"), "tres\n");
});
