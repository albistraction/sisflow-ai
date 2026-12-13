import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { publishToApp } from "../src/kb/sync.js";

test("publishes the KB folder to SisFlow: new, changed, unchanged and conflicting documents", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kbpub-"));
  fs.mkdirSync(path.join(dir, "flows"));
  fs.writeFileSync(path.join(dir, "README.md"), "# Visão\n");
  fs.writeFileSync(path.join(dir, "flows", "a.md"), "# A novo\n");
  fs.writeFileSync(path.join(dir, "flows", "b.md"), "# B\n");
  fs.writeFileSync(path.join(dir, "flows", "c.md"), "# C meu\n");
  const server = { "flows/a.md": { content: "# A\n", version: 2 }, "flows/b.md": { content: "# B\n", version: 1 }, "flows/c.md": { content: "# C\n", version: 5 } };
  const writes = [];
  const api = {
    kbDocument: async (_p, p) => { if (!server[p]) { const e = new Error("404"); e.status = 404; throw e; } return server[p]; },
    kbWrite: async (_p, body) => {
      if (body.path === "flows/c.md") { const e = new Error("409"); e.status = 409; throw e; }
      writes.push(body);
      return { path: body.path, version: 1 };
    },
  };
  const r = await publishToApp(api, { projectId: "p", kbDir: dir });
  assert.deepEqual(r.created, ["README.md"]);
  assert.deepEqual(r.updated, ["flows/a.md"]);
  assert.equal(r.unchanged, 1);
  assert.deepEqual(r.conflicts, ["flows/c.md"]);
  assert.equal(writes.find((w) => w.path === "flows/a.md").baseVersion, 2); // never overwrites someone else's newer edit
  assert.equal(writes.find((w) => w.path === "README.md").baseVersion, undefined);
});
