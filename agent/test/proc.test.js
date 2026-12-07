import { test } from "node:test";
import assert from "node:assert/strict";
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
