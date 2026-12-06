import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
// Isolate the runner config BEFORE loading modules that persist it (never touch ~/.sisflow in tests).
process.env.SISFLOW_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "sf-home-"));
const { parseRemote } = await import("../src/repo-ref.js");
const { findClones } = await import("../src/scan.js");
const { resolveRepoPath } = await import("../src/workspace.js");

const slug = (r) => parseRemote(r)?.slug ?? null;

test("parseRemote matches the server rules", () => {
  assert.equal(slug("https://github.com/Albistraction/Dispeak.git"), "github.com/albistraction/dispeak");
  assert.equal(slug("git@github.com:albistraction/dispeak.git"), "github.com/albistraction/dispeak");
  assert.equal(slug("ssh://git@github.acme.corp:7999/team/api.git"), "github.acme.corp/team/api");
  assert.equal(parseRemote("git@github.acme.corp:team/api.git").provider, "GITHUB_ENTERPRISE");
  const ado = "dev.azure.com/acme/my project/web";
  assert.equal(slug("https://acme@dev.azure.com/acme/My%20Project/_git/web"), ado);
  assert.equal(slug("git@ssh.dev.azure.com:v3/acme/My%20Project/web"), ado);
  assert.equal(slug("https://acme.visualstudio.com/DefaultCollection/My%20Project/_git/web"), ado);
  for (const bad of ["", "not a url", "https://github.com/onlyowner", "https://github.com/a/b/c", "C:\\code\\repo", "file:///tmp/repo"]) {
    assert.equal(parseRemote(bad), null, bad);
  }
});

function gitIn(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function makeRepo(dir, remote) {
  fs.mkdirSync(dir, { recursive: true });
  gitIn(dir, "init", "-q", "-b", "main");
  gitIn(dir, "remote", "add", "origin", remote);
  return dir;
}

test("findClones finds clones with recognized remotes and skips nested folders", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sf-scan-"));
  makeRepo(path.join(root, "work", "api"), "git@github.acme.corp:team/api.git");
  makeRepo(path.join(root, "side", "dispeak"), "https://github.com/albistraction/dispeak.git");
  makeRepo(path.join(root, "side", "local-only"), "C:/not/a/remote");
  fs.mkdirSync(path.join(root, "side", "dispeak", "node_modules", "x"), { recursive: true });
  const found = (await findClones([root])).map((c) => c.ref.slug).sort();
  assert.deepEqual(found, ["github.acme.corp/team/api", "github.com/albistraction/dispeak"]);
});

test("resolveRepoPath uses the mapping, then scan roots, then clones", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sf-resolve-"));
  const mapped = makeRepo(path.join(root, "projects", "dispeak"), "https://github.com/albistraction/dispeak.git");
  const config = { repos: {}, scanRoots: [path.join(root, "projects")], clonesDir: path.join(root, "clones"), autoClone: true };
  const run = { repository: "github.com/albistraction/dispeak", repositoryInfo: { slug: "github.com/albistraction/dispeak", name: "dispeak",
    host: "github.com", owner: "albistraction" } };

  // found by scanning, then remembered
  assert.equal(await resolveRepoPath(config, run), path.resolve(mapped));
  assert.equal(config.repos["github.com/albistraction/dispeak"], path.resolve(mapped));

  // a stale mapping pointing to another repository is ignored
  const other = makeRepo(path.join(root, "other"), "https://github.com/someone/else.git");
  config.repos["github.com/albistraction/dispeak"] = other;
  assert.equal(await resolveRepoPath(config, run), path.resolve(mapped));

  // not found anywhere → cloned from cloneUrl into clonesDir/<host>/<owner>/<repo>
  const origin = path.join(root, "origin.git");
  const seed = makeRepo(path.join(root, "seed"), "https://example.invalid/x/y.git");
  fs.writeFileSync(path.join(seed, "README.md"), "hi");
  gitIn(seed, "add", "-A");
  gitIn(seed, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init");
  execFileSync("git", ["clone", "-q", "--bare", seed, origin]);
  const cloneRun = { repository: "github.acme.corp/team/api", repositoryInfo: { slug: "github.acme.corp/team/api", name: "api",
    owner: "team", host: "github.acme.corp", cloneUrl: origin } };
  const cloned = await resolveRepoPath({ ...config, scanRoots: [] }, cloneRun);
  assert.equal(cloned, path.join(root, "clones", "github.acme.corp", "team", "api"));
  assert.ok(fs.existsSync(path.join(cloned, "README.md")));

  // autoClone disabled → clear error
  await assert.rejects(resolveRepoPath({ repos: {}, scanRoots: [], autoClone: false }, { repository: "github.com/a/missing",
    repositoryInfo: { slug: "github.com/a/missing", name: "missing", cloneUrl: "https://github.com/a/missing.git" } }), /repos scan/);
});
