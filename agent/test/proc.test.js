import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { gitErrorDetail } from "../src/proc.js";

test("a git error keeps the reason, not the checkout progress that precedes it", () => {
  const progress = Array.from({ length: 400 }, (_, i) => `Updating files:  ${i % 100}% (${i * 80}/34776)`).join("\r");
  const out = `Preparing worktree (resetting branch 'ai/x'; was at fb285bbbe7)\n${progress}\nerror: unable to create file src/muito/longo/Arquivo.java: Filename too long\nfatal: Could not reset index file to revision 'HEAD'.\n`;
  const detail = gitErrorDetail(out);
  assert.doesNotMatch(detail, /Updating files/);
  assert.match(detail, /Filename too long/);
  assert.match(detail, /fatal: Could not reset index file/);
  assert.match(gitErrorDetail("remote: Counting objects:  50% (1/2)\nfatal: repository not found"), /^fatal: repository not found$/);
  const long = gitErrorDetail("a\n".repeat(3000) + "fatal: fim");
  assert.ok(long.length <= 1501 && long.endsWith("fatal: fim"));
});

test("a command that leaves a program running in the background still ends (the program keeps its stdout)", async () => {
  const { run } = await import("../src/proc.js");
  // Like the agent restarting a server: the grandchild inherits stdout/stderr and outlives the command.
  const script = `require("child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "inherit", detached: true }).unref(); console.log("pronto");`;
  const started = Date.now();
  const res = await run(process.execPath, ["-e", script], { exitGraceMs: 300, timeoutMs: 30_000 });
  assert.equal(res.code, 0);
  assert.match(res.stdout, /pronto/);
  assert.ok(Date.now() - started < 10_000, `levou ${Date.now() - started} ms`);
});

test("Claude that prints its result but does not exit is stopped, and the step keeps the result", async () => {
  const { runClaude } = await import("../src/claude.js");
  const started = Date.now();
  const events = [];
  const res = await runClaude({ claudePath: process.execPath, claudeArgs: [fileURLToPath(new URL("./hanging-claude.js", import.meta.url))], claudeExitGraceMs: 300, allowAllMcp: false },
    { cwd: process.cwd(), prompt: "x", timeoutMinutes: 1, onEvent: (level, kind, message) => events.push(message) });
  assert.equal(res.result, "feito");
  assert.equal(res.isError, false);
  assert.ok(Date.now() - started < 20_000, `levou ${Date.now() - started} ms`);
  assert.ok(events.some((m) => /não terminou/.test(m)));
});
