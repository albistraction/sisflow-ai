import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchPrChecks, parsePrUrl, overall, describeChecks } from "../src/pr-checks.js";

const ok = (value) => ({ code: 0, stdout: JSON.stringify(value), stderr: "" });
const notFound = { code: 1, stdout: "", stderr: "HTTP 404" };

test("recognises GitHub, GitHub Enterprise and Azure Repos pull request URLs", () => {
  assert.deepEqual(parsePrUrl("https://github.com/acme/app/pull/12"), { provider: "GITHUB", host: "github.com", owner: "acme", repo: "app", number: 12 });
  assert.equal(parsePrUrl("https://ghe.example.com/acme/app/pull/3/files").provider, "GITHUB_ENTERPRISE");
  assert.deepEqual(parsePrUrl("https://dev.azure.com/acme/ERP%20-%20Senior/_git/app/pullrequest/7"),
    { provider: "AZURE_REPOS", org: "acme", orgUrl: "https://dev.azure.com/acme", project: "ERP - Senior", repo: "app", id: 7 });
  assert.equal(parsePrUrl("https://acme.visualstudio.com/Proj/_git/app/pullrequest/9").orgUrl, "https://acme.visualstudio.com");
  // Nothing that could reach a shell or another host.
  assert.equal(parsePrUrl("http://github.com/acme/app/pull/1"), null);
  assert.equal(parsePrUrl("https://github.com/acme/app;rm -rf/pull/1"), null);
  assert.equal(parsePrUrl("https://dev.azure.com/acme/p%22%26calc/_git/app/pullrequest/7"), null);
  assert.equal(parsePrUrl("not a url"), null);
});

test("overall status: a failure fails, anything pending keeps it running", () => {
  assert.equal(overall([]), "NONE");
  assert.equal(overall(["SUCCESS", "SKIPPED"]), "SUCCESS");
  assert.equal(overall(["SUCCESS", "RUNNING"]), "RUNNING");
  assert.equal(overall(["RUNNING", "FAILED"]), "FAILED");
  assert.equal(overall(["SUCCESS", "CANCELED"]), "FAILED");
});

test("GitHub: Actions jobs become stages, other apps and commit statuses become pipelines", async () => {
  const calls = [];
  const exec = async (tool, args) => {
    calls.push([tool, ...args]);
    const path = args[args.length - 1];
    if (path.endsWith("/pulls/12")) return ok({ head: { sha: "abc" } });
    if (path.includes("/actions/runs?head_sha=abc")) return ok({ workflow_runs: [
      { id: 1, workflow_id: 10, run_number: 1, name: "Verify", status: "completed", conclusion: "failure", html_url: "https://github.com/acme/app/actions/runs/1" },
      { id: 2, workflow_id: 10, run_number: 2, name: "Verify", status: "in_progress", conclusion: null, html_url: "https://github.com/acme/app/actions/runs/2" },
    ] });
    if (path.includes("/actions/runs/2/jobs")) return ok({ jobs: [
      { name: "backend", status: "completed", conclusion: "success", html_url: "https://github.com/j/1", started_at: "2026-01-01T00:00:00Z", completed_at: "2026-01-01T00:01:30Z" },
      { name: "frontend", status: "in_progress", conclusion: null },
      { name: "deploy", status: "queued", conclusion: null },
    ] });
    if (path.includes("/check-runs")) return ok({ check_runs: [
      { name: "backend", status: "completed", conclusion: "success", app: { slug: "github-actions", name: "GitHub Actions" } },
      { name: "sonar", status: "completed", conclusion: "success", app: { slug: "sonarcloud", name: "SonarCloud" } },
    ] });
    if (path.includes("/status")) return ok({ statuses: [{ context: "continuous-integration/jenkins/pr-merge", state: "failure", target_url: "https://jenkins.example.com/job/1" }] });
    return notFound;
  };
  const snap = await fetchPrChecks("https://github.com/acme/app/pull/12", { exec });
  assert.equal(snap.provider, "GITHUB");
  assert.deepEqual(snap.pipelines.map((p) => [p.name, p.status]), [["Verify", "RUNNING"], ["SonarCloud", "SUCCESS"], ["Status checks", "FAILED"]]);
  assert.deepEqual(snap.pipelines[0].stages.map((s) => s.status), ["SUCCESS", "RUNNING", "PENDING"], "only the latest attempt of a workflow counts");
  assert.equal(snap.pipelines[0].stages[0].durationSec, 90);
  assert.equal(snap.status, "FAILED");
  assert.ok(calls.every((c) => c[0] === "gh" && c[1] === "api" && !c.includes("--hostname")));
  assert.match(describeChecks(snap), /Verify: ✔ backend — … frontend — · deploy/);
});

test("GitHub Enterprise passes the host, and a PR without checks has no pipeline", async () => {
  const seen = [];
  const exec = async (tool, args, opts) => {
    seen.push({ args, host: opts.host });
    return args[args.length - 1].endsWith("/pulls/3") ? ok({ head: { sha: "s" } }) : notFound;
  };
  const snap = await fetchPrChecks("https://ghe.example.com/acme/app/pull/3", { exec });
  assert.equal(snap.status, "NONE");
  assert.deepEqual(snap.pipelines, []);
  assert.ok(seen.every((c) => c.host === "ghe.example.com" && c.args[1] === "--hostname" && c.args[2] === "ghe.example.com"));
  assert.equal(describeChecks(snap), "O PR não tem pipeline.");
});

test("Azure Repos: build policies are pipelines and the build's stages are the stages", async () => {
  const exec = async (tool, args) => {
    assert.equal(tool, "az");
    assert.ok(args.includes("https://dev.azure.com/acme"));
    if (args[0] === "repos") return ok([
      { status: "approved", configuration: { type: { displayName: "Minimum number of reviewers" } } },
      { status: "running", configuration: { type: { displayName: "Build" }, settings: { displayName: "CI do ERP" } }, context: { buildId: 55 } },
      { status: "queued", configuration: { type: { displayName: "Build" }, settings: {} }, context: {} },
    ]);
    assert.ok(args.includes("project=ERP - Senior") && args.includes("buildId=55"));
    return ok({ records: [
      { type: "Job", name: "job", state: "completed", result: "succeeded" },
      { type: "Stage", name: "Test", order: 2, state: "inProgress" },
      { type: "Stage", name: "Build", order: 1, state: "completed", result: "succeeded", startTime: "2026-01-01T00:00:00Z", finishTime: "2026-01-01T00:02:00Z" },
      { type: "Stage", name: "Deploy", order: 3, state: "pending" },
    ] });
  };
  const snap = await fetchPrChecks("https://dev.azure.com/acme/ERP%20-%20Senior/_git/app/pullrequest/7", { exec });
  assert.equal(snap.pipelines.length, 2, "reviewer policies are not pipelines");
  assert.deepEqual(snap.pipelines[0].stages.map((s) => [s.name, s.status]), [["Build", "SUCCESS"], ["Test", "RUNNING"], ["Deploy", "PENDING"]]);
  assert.equal(snap.pipelines[0].url, "https://dev.azure.com/acme/ERP%20-%20Senior/_build/results?buildId=55");
  assert.deepEqual(snap.pipelines[1].stages, [{ name: "Build", status: "PENDING", url: undefined }]);
  assert.equal(snap.status, "RUNNING");
});

test("an unknown URL or a failing CLI is an error the step can report", async () => {
  await assert.rejects(fetchPrChecks("https://example.com/x"), /Não reconheci a URL/);
  await assert.rejects(fetchPrChecks("https://github.com/acme/app/pull/1", { exec: async () => ({ code: 1, stdout: "", stderr: "HTTP 401: Bad credentials" }) }), /Bad credentials/);
});

test("without gh, the pipeline is read from the GitHub API with the SisFlow token", async () => {
  const { githubApiUrl, githubApiFetch } = await import("../src/pr-checks.js");
  assert.equal(githubApiUrl("github.com", "repos/a/b/pulls/1"), "https://api.github.com/repos/a/b/pulls/1");
  assert.equal(githubApiUrl("GHE.example.com", "/repos/a/b"), "https://ghe.example.com/api/v3/repos/a/b");
  const seen = [];
  const ok = await githubApiFetch("github.com", "repos/a/b", "tok", async (url, init) => { seen.push([url, init.headers.Authorization]); return { ok: true, status: 200, text: async () => '{"x":1}' }; });
  assert.deepEqual(ok, { code: 0, stdout: '{"x":1}', stderr: "" });
  assert.deepEqual(seen, [["https://api.github.com/repos/a/b", "Bearer tok"]]);
  const refused = await githubApiFetch("github.com", "repos/a/b", "tok", async () => ({ ok: false, status: 403, text: async () => "SSO" }));
  assert.equal(refused.code, 1);
  assert.match(refused.stderr, /HTTP 403: SSO/);
});
