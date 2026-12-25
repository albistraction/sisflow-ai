// Exercises the running stack and writes one line per call: "<label> <status> <json shape>".
// Run it against the JVM and the native images; the two outputs must be identical.
import fs from "node:fs"; import { execFileSync } from "node:child_process";
import { createClient } from "../../agent/src/api.js";
const [T, A, N] = ["http://localhost:9090", "http://localhost:9091", "http://localhost:9092"];
const out = [], failures = [];
const shape = (v) => v === null ? "null" : Array.isArray(v) ? `[${v.length ? shape(v[0]) : ""}]`
  : typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${/^[0-9a-f-]{36}$/.test(k) ? "<id>" : k}:${shape(v[k])}`).join(",")}}` : typeof v;
const rec = (l, s, b) => out.push(`${l} ${s} ${b === undefined ? "" : shape(b)}`);
const must = (l, ok, extra = "") => { out.push(`CHECK ${l} ${ok ? "ok" : "FAILED"}`); if (!ok) failures.push(`${l} ${extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(base, token, method, path, body, label, raw) {
  const h = {}; if (token) h.Authorization = `Bearer ${token}`; if (body !== undefined && !raw) h["Content-Type"] = "application/json";
  const r = await fetch(base + path, { method, headers: h, body: raw ? body : body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  const t = await r.text(); let j; try { j = t ? JSON.parse(t) : undefined; } catch { j = "text"; }
  rec(label ?? `${method} ${path}`, r.status, j); return { status: r.status, body: j, headers: r.headers };
}
const sql = (q) => execFileSync("docker", ["exec", "pg", "psql", "-U", "sisflow", "-qtAc", q]).toString().trim();
const cookie = (r, n) => r.headers.getSetCookie().map((c) => c.match(new RegExp(`^${n}=([^;]+)`))?.[1]).find(Boolean);

// ── auth ──
const login = (email, password, l) => call(A, null, "POST", "/auth/login", { email, password }, l);
const li = await login("admin@test.local", "test-password-123", "login admin"); const admin = cookie(li, "sisflow_access");
must("admin login", li.status === 200 && admin);
await login("admin@test.local", "wrong-password", "login wrong");
await call(A, null, "POST", "/auth/refresh", { refreshToken: cookie(li, "sisflow_refresh") }, "refresh");
await call(A, null, "POST", "/auth/refresh", { refreshToken: "nope" }, "refresh invalid");
await call(A, null, "POST", "/auth/register", { email: "x" }, "register invalid");
const reg = await call(A, null, "POST", "/auth/register", { email: "new@test.local", password: "test-password-123", fullName: "New", organizationName: "New Org" }, "register");
must("register", reg.status === 200);
const mail = async (s) => { for (let i = 0; i < 40; i++) { const l = execFileSync("docker", ["logs", "resend"]).toString().split("\n").filter((x) => x.startsWith("MAIL ") && x.includes(s)); if (l.length) return JSON.parse(l.at(-1).slice(5)); await sleep(250); } };
const m1 = await mail("email-confirmed?token="); must("confirmation e-mail through RabbitMQ and Resend", m1); rec("mail body", 0, m1);
const c1 = await call(A, null, "GET", `/auth/confirm-email?token=${m1?.html.match(/token=([^"]+)/)?.[1]}`, undefined, "confirm-email"); must("confirm e-mail", c1.status === 200);
await call(A, null, "POST", "/auth/reset-password", { email: "new@test.local" }, "reset request");
const m2 = await mail("reset-password?token="); must("reset e-mail", m2);
await call(A, null, "POST", "/auth/reset-password/confirm", { token: m2?.html.match(/token=([^"]+)/)?.[1], password: "another-password-1" }, "reset confirm");
must("login after reset", (await login("new@test.local", "another-password-1", "login after reset")).status === 200);
const otherTenant = cookie(c1, "sisflow_access");
sql("INSERT INTO users(id,tenant_id,email,password_hash,name,type,role,email_confirmed,created_at) SELECT gen_random_uuid(),tenant_id,'client@test.local',password_hash,'Client','end_user','client',true,now() FROM users WHERE email='admin@test.local'");
const client = cookie(await login("client@test.local", "test-password-123", "login client"), "sisflow_access");
must("client login", client); must("other tenant login", otherTenant);

// ── data ──
const t = (m, p, b, l) => call(T, admin, m, p, b, l);
const cust = (await t("POST", "/customers", { name: "C", document: "11222333000181" })).body; must("customer", cust?.id);
await t("POST", "/customers", { name: "C", document: "11111111111111" }, "customer invalid cnpj");
const sys = (await t("POST", "/systems", { name: "S", customerId: cust.id })).body; must("system", sys?.id);
const proj = (await t("POST", "/projects", { name: "P", projectKey: "PRJ", systemId: sys.id })).body; must("project", proj?.id);
const tk = (await t("POST", "/tickets", { title: "Card", description: "<b>x</b>", priority: "high", type: "bug", customerId: cust.id, projectId: proj.id, dueDate: "2027-01-10" })).body; must("ticket", tk?.id);
await t("PUT", `/tickets/${tk.id}`, { title: "Card 2" }, "ticket update");
await t("POST", "/ai/git-accounts", { name: "gh", host: "github.com", token: "ghp_invalid" }, "git account (TLS to GitHub)");
const wf = await t("POST", "/ai/workflows", { name: "W", steps: [{ type: "AGENT", name: "a", prompt: "p {key}" }, { type: "COMMENT", name: "c", message: "m" }] }, "workflow"); must("workflow", wf.status === 201);
const tok = await t("POST", "/ai/tokens", { name: "runner" }, "token");
const plain = Object.values(tok.body ?? {}).find((v) => typeof v === "string" && v.startsWith("sfa_")); must("agent token", plain);

// ── uploads: PNG / JPEG in, WebP out ──
for (const [f, type] of [["frontend/public/favicon.png", "image/png"], ["/tmp/sample.jpg", "image/jpeg"]]) {
  const fd = new FormData(); fd.append("file", new Blob([fs.readFileSync(f)], { type }), "f"); fd.append("bucket", "avatars");
  const u = await call(T, admin, "POST", "/files/upload", fd, `upload ${type}`, true); must(`upload ${type}`, u.status === 200);
  const name = u.body?.url?.split("/").pop();
  const head = name ? execFileSync("docker", ["exec", "ticket", "head", "-c", "12", `/app/uploads/avatars/${name}`]) : Buffer.alloc(0);
  must(`webp written ${type}`, head.subarray(8, 12).toString() === "WEBP");
}

// ── SSE ──
const events = []; const ac = new AbortController();
fetch(`${N}/notifications/stream`, { headers: { Authorization: `Bearer ${admin}` }, signal: ac.signal }).then(async (r) => { for await (const c of r.body) events.push(Buffer.from(c).toString()); }).catch(() => {});
await sleep(1500);
const adminId = sql("SELECT id FROM users WHERE email='admin@test.local'");
await fetch("http://localhost:15672/api/exchanges/%2f/sisflow.notifications/publish", { method: "POST", headers: { Authorization: "Basic " + Buffer.from("sisflow:sisflow").toString("base64") },
  body: JSON.stringify({ routing_key: "ticket.transfer", payload_encoding: "string", properties: { content_type: "application/json" },
    payload: JSON.stringify({ type: "TRANSFERRED_TICKET", userId: adminId, ticketId: tk.id, ticketCode: 1, ticketTitle: "t", message: "m", transferredByUserId: adminId, transferredByName: "n", occurredAt: "2026-12-24T10:00:00Z" }) }) });
await call(N, null, "GET", "/notifications/stream", undefined, "sse without token");
await call(N, "bad.token.x", "GET", "/notifications/stream", undefined, "sse bad token");

// ── a complete task, with the real runner client (agent/src/api.js) ──
// In production nginx removes the /api prefix the client adds.
const realFetch = globalThis.fetch; globalThis.fetch = (u, o) => realFetch(typeof u === "string" ? u.replace(":9090/api/agent/", ":9090/agent/") : u, o);
const api = createClient({ url: T, token: plain, runnerName: "test-runner" });
const step = async (l, f) => { try { const r = await f(); rec(`agent ${l}`, "ok", r); return r; } catch (e) { rec(`agent ${l}`, e.status ?? e.message); failures.push(`agent ${l}: ${e.message}`); } };
await step("me", () => api.me());
await step("hello", () => api.hello({ name: "test-runner", hostname: "h", os: "linux", version: "1", ghHosts: ["github.com"] }));
await step("claim empty", () => api.claim("test-runner"));
const st = await t("POST", "/ai/runs", { workflowId: wf.body?.id, ticketId: tk.id }, "run start"); must("run queued", st.status === 201 || st.status === 200, JSON.stringify(st.body));
const run = await step("claim", () => api.claim("test-runner")); must("run claimed", run); const id = run?.id ?? st.body?.id;
await step("heartbeat", () => api.heartbeat(id));
await step("step started", () => api.step(id, 0, "STARTED", "s"));
await step("events", () => api.events(id, [{ stepIndex: 0, level: "INFO", kind: "TEXT", message: "ação 🚀" }]));
const q = await step("ask", () => api.ask(id, "Which?"));
await t("POST", `/ai/runs/${id}/questions/${q?.id}/answer`, { answer: "That" }, "answer");
must("answer reached the runner", (await step("question", () => api.question(id, q?.id)))?.answer === "That");
await step("diff", () => api.diff(id, { files: [{ path: "a", status: "M" }], patch: "p" }));
await step("approval", () => api.approval(id, "ok?")); await t("POST", `/ai/runs/${id}/approve`, {}, "approve");
await step("heartbeat approved", () => api.heartbeat(id));
await step("pr checks", () => api.prChecks(id, { pipelines: [{ name: "ci", status: "SUCCEEDED", stages: [{ name: "b", status: "SUCCEEDED" }] }] }));
await step("comment", () => api.comment(id, "**done**"));
await step("step done", () => api.step(id, 0, "SUCCEEDED", "s"));
await step("result", () => api.result(id, { summary: "r", agentSessionId: "abc" }));
must("run completed", (await step("complete", () => api.complete(id, { status: "SUCCEEDED", summary: "ok" })))?.status === "SUCCEEDED");
await step("commands", () => api.claimCommand(["github.com"])); await step("repos", () => api.repos());
await step("scan", () => api.scan([{ remoteUrl: "https://github.com/o/r.git", defaultBranch: "main" }])).catch(() => {});
await step("kb write", () => api.kbWrite(proj.id, { path: "docs/a.md", content: "# A\n\n| a | b |\n|---|---|\n| 1 | 2 |\n", title: "A" }));
await step("kb documents", () => api.kbDocuments(proj.id)); await step("kb search", () => api.kbSearch("docs", proj.id));

// ── every endpoint of the index: GETs twice (second read comes from the Redis cache), as admin, client, other tenant, anonymous;
//    writes with an empty body ──
const ids = { projectId: proj.id, customerId: cust.id, systemId: sys.id, ticketId: tk.id, userId: adminId, questionId: q?.id };
const byPrefix = [["/projects", proj.id], ["/systems", sys.id], ["/customers", cust.id], ["/tickets", tk.id], ["/work-items", tk.id], ["/ai/runs", id], ["/agent/v1/runs", id], ["/ai/workflows", wf.body?.id], ["/agent/v1/workflows", wf.body?.id]];
const fill = (p) => p.replace(/\{(\w+)\}/g, (_, k) => ids[k] || (k === "id" && byPrefix.find(([x]) => p.startsWith(x))?.[1]) || "00000000-0000-0000-0000-00000000dead");
const rows = fs.readFileSync("docs/ai/ENDPOINT_INDEX.md", "utf8").split("\n").map((l) => l.match(/^\| (GET|POST|PUT|PATCH|DELETE) \| `([^`]+)` .*`(src|services\/\w+-service)\//)).filter((m) => m && m[3] === "src").map((m) => [m[1], m[2]]);
const gets = rows.filter(([m]) => m === "GET"), writes = rows.filter(([m, p]) => m !== "GET" && m !== "DELETE" && !p.includes("redis"));
for (const [, p] of gets) { const tk2 = p.startsWith("/agent/v1") ? plain : admin; for (const n of [1, 2]) await call(T, tk2, "GET", fill(p), undefined, `GET ${p} admin#${n}`); }
for (const [who, tkn] of [["client", client], ["otherTenant", otherTenant], ["anonymous", null]]) for (const [, p] of gets) await call(T, tkn, "GET", fill(p), undefined, `GET ${p} ${who}`);
for (const [m, p] of writes) for (const [who, tkn] of [["anonymous", null], ["client", client], ["admin", p.startsWith("/agent/v1") ? plain : admin]]) await call(T, tkn, m, fill(p), {}, `${m} ${p} {} ${who}`);
must("anonymous is refused", out.filter((l) => l.startsWith("GET /projects anonymous")).every((l) => l.includes(" 401 ")));
for (let i = 0; i < 60 && !events.join("").includes("event:heartbeat"); i++) await sleep(500);
const sse = events.join(""); ac.abort();
must("sse connected", sse.includes("event:connected")); must("sse notification", sse.includes('"ticketTitle":"t"') && sse.includes("event:notification")); must("sse heartbeat", sse.includes("event:heartbeat"));
fs.writeFileSync(process.argv[2], out.join("\n") + "\n"); fs.writeFileSync(process.argv[2] + ".failures", failures.join("\n"));
console.log(`${out.length} calls, ${failures.length} failed checks\n${failures.join("\n")}`);
