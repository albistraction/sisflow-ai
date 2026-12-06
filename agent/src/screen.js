import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";

/**
 * Screen sharing over WebRTC (peer to peer), without RustDesk or any relay server.
 *
 * The app sends an SDP offer through the runner command queue. The runner starts a hidden Edge/Chrome window that
 * captures the screen (getDisplayMedia, auto-selected by command-line flags), answers the offer and streams the
 * screen straight to the viewer's browser. Mouse/keyboard events come back over a data channel and are injected
 * into this machine (Windows: user32 SendInput via a resident PowerShell; Linux: xdotool).
 */

export const DEFAULT_ICE = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];
const ANSWER_TIMEOUT_MS = 30_000;
const sessions = new Set();

export function findBrowser(config = {}) {
  const list = [];
  if (config.browserPath) list.push(config.browserPath);
  if (process.platform === "win32") {
    const pf = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
    for (const base of pf) {
      list.push(path.join(base, "Microsoft", "Edge", "Application", "msedge.exe"));
      list.push(path.join(base, "Google", "Chrome", "Application", "chrome.exe"));
    }
  } else if (process.platform === "darwin") {
    list.push("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge");
  } else {
    for (const n of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"]) {
      const r = spawnSync("which", [n], { encoding: "utf8" });
      if (r.status === 0 && r.stdout.trim()) list.push(r.stdout.trim());
    }
  }
  return list.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;
}

/** What this machine supports, reported in the runner hello. */
export function screenSupport(config = {}) {
  if (config.screenSharing === false || config.screenSharing === "false") return { ok: false, reason: "desativado (config set screenSharing false)" };
  if (process.platform === "darwin") return { ok: false, reason: "macOS ainda não suportado" };
  if (!findBrowser(config)) return { ok: false, reason: "Edge/Chrome não encontrado (config set browserPath <caminho>)" };
  if (process.platform === "linux" && spawnSync("which", ["xdotool"]).status !== 0) return { ok: true, reason: "sem xdotool: só visualização" };
  return { ok: true };
}

// ── Input injection ──────────────────────────────────────────────────────────

/** KeyboardEvent.code → Windows virtual-key code (+ extended flag). */
const VK = {
  Backspace: 0x08, Tab: 0x09, Enter: 0x0d, ShiftLeft: 0xa0, ShiftRight: 0xa1, ControlLeft: 0xa2, ControlRight: [0xa3, 1],
  AltLeft: 0xa4, AltRight: [0xa5, 1], Pause: 0x13, CapsLock: 0x14, Escape: 0x1b, Space: 0x20, PageUp: [0x21, 1], PageDown: [0x22, 1],
  End: [0x23, 1], Home: [0x24, 1], ArrowLeft: [0x25, 1], ArrowUp: [0x26, 1], ArrowRight: [0x27, 1], ArrowDown: [0x28, 1],
  PrintScreen: [0x2c, 1], Insert: [0x2d, 1], Delete: [0x2e, 1], MetaLeft: [0x5b, 1], MetaRight: [0x5c, 1], ContextMenu: [0x5d, 1],
  NumpadMultiply: 0x6a, NumpadAdd: 0x6b, NumpadSubtract: 0x6d, NumpadDecimal: 0x6e, NumpadDivide: [0x6f, 1], NumpadEnter: [0x0d, 1],
  NumpadComma: 0xc2, NumLock: [0x90, 1], ScrollLock: 0x91, Semicolon: 0xba, Equal: 0xbb, Comma: 0xbc, Minus: 0xbd, Period: 0xbe,
  Slash: 0xbf, Backquote: 0xc0, IntlRo: 0xc1, BracketLeft: 0xdb, Backslash: 0xdc, BracketRight: 0xdd, Quote: 0xde, IntlBackslash: 0xe2,
};
for (let i = 0; i < 26; i++) VK[`Key${String.fromCharCode(65 + i)}`] = 65 + i;
for (let i = 0; i < 10; i++) { VK[`Digit${i}`] = 0x30 + i; VK[`Numpad${i}`] = 0x60 + i; }
for (let i = 1; i <= 24; i++) VK[`F${i}`] = 0x6f + i;

export function winKey(code) {
  const v = VK[code];
  if (v === undefined) return null;
  return Array.isArray(v) ? { vk: v[0], ext: 1 } : { vk: v, ext: 0 };
}

const XKEY = {
  Backspace: "BackSpace", Tab: "Tab", Enter: "Return", NumpadEnter: "KP_Enter", ShiftLeft: "Shift_L", ShiftRight: "Shift_R",
  ControlLeft: "Control_L", ControlRight: "Control_R", AltLeft: "Alt_L", AltRight: "ISO_Level3_Shift", MetaLeft: "Super_L", MetaRight: "Super_R",
  CapsLock: "Caps_Lock", Escape: "Escape", Space: "space", PageUp: "Prior", PageDown: "Next", End: "End", Home: "Home",
  ArrowLeft: "Left", ArrowUp: "Up", ArrowRight: "Right", ArrowDown: "Down", Insert: "Insert", Delete: "Delete", Minus: "minus",
  Equal: "equal", BracketLeft: "bracketleft", BracketRight: "bracketright", Backslash: "backslash", Semicolon: "semicolon",
  Quote: "apostrophe", Backquote: "grave", Comma: "comma", Period: "period", Slash: "slash", ContextMenu: "Menu",
};
function xKey(code) {
  if (XKEY[code]) return XKEY[code];
  let m = code.match(/^Key([A-Z])$/); if (m) return m[1].toLowerCase();
  m = code.match(/^Digit(\d)$/); if (m) return m[1];
  m = code.match(/^Numpad(\d)$/); if (m) return `KP_${m[1]}`;
  m = code.match(/^F(\d+)$/); if (m) return code;
  return null;
}

const WIN_INJECTOR = String.raw`
$ErrorActionPreference = 'Continue'; $ProgressPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class SfIn {
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx; public int dy; public uint data; public uint flags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort vk; public ushort scan; public uint flags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct U { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public U u; }
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] static extern uint MapVirtualKey(uint code, uint type);
  [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] inputs, int size);
  public static void Init() { SetProcessDPIAware(); }
  static void Send(INPUT i) { SendInput(1, new INPUT[] { i }, Marshal.SizeOf(typeof(INPUT))); }
  static INPUT Mouse(uint flags, uint data) { INPUT i = new INPUT(); i.type = 0; i.u.mi.flags = flags; i.u.mi.data = data; return i; }
  public static void Move(int x, int y) { SetCursorPos(x * GetSystemMetrics(0) / 65535, y * GetSystemMetrics(1) / 65535); }
  public static void Button(int b, int down) {
    uint[] dn = { 0x2, 0x20, 0x8 }; uint[] up = { 0x4, 0x40, 0x10 };
    if (b < 0 || b > 2) return; Send(Mouse(down == 1 ? dn[b] : up[b], 0));
  }
  public static void Wheel(int dy, int dx) {
    if (dy != 0) Send(Mouse(0x800, unchecked((uint)dy)));
    if (dx != 0) Send(Mouse(0x1000, unchecked((uint)dx)));
  }
  public static void Key(int vk, int down, int ext) {
    INPUT i = new INPUT(); i.type = 1; i.u.ki.vk = (ushort)vk; i.u.ki.scan = (ushort)MapVirtualKey((uint)vk, 0);
    i.u.ki.flags = (uint)((down == 1 ? 0 : 2) | (ext == 1 ? 1 : 0)); Send(i);
  }
  public static void Text(string s) {
    foreach (char c in s) {
      if (c == '\r') continue;
      if (c == '\n') { Key(0x0D, 1, 0); Key(0x0D, 0, 0); continue; }
      INPUT i = new INPUT(); i.type = 1; i.u.ki.scan = c; i.u.ki.flags = 4; Send(i);
      i.u.ki.flags = 4 | 2; Send(i);
    }
  }
}
'@
[SfIn]::Init()
while ($null -ne ($l = [Console]::In.ReadLine())) {
  $p = $l.Split(' ')
  switch ($p[0]) {
    'm' { [SfIn]::Move([int]$p[1], [int]$p[2]) }
    'b' { [SfIn]::Button([int]$p[1], [int]$p[2]) }
    'w' { [SfIn]::Wheel([int]$p[1], [int]$p[2]) }
    'k' { [SfIn]::Key([int]$p[1], [int]$p[2], [int]$p[3]) }
    't' { [SfIn]::Text([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($p[1]))) }
  }
}
`;

const clamp = (v) => Math.max(0, Math.min(65535, Math.round(Number(v) * 65535) || 0));

/** Returns { send(event), close() }. Events: {t:"m",x,y} (0..1) · {t:"b",b,down,x,y} · {t:"w",dy,dx} · {t:"k",code,down} · {t:"txt",s}. */
export function createInjector(log = () => {}) {
  if (process.platform === "win32") {
    const ps = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand",
      Buffer.from(WIN_INJECTOR, "utf16le").toString("base64")], { stdio: ["pipe", "ignore", "pipe"], windowsHide: true });
    ps.stderr.on("data", (d) => {
      const text = String(d).trim();
      if (text && !/CLIXML|<Objs|<Obj |progress/i.test(text)) log(`entrada remota: ${text.slice(0, 300)}`);
    });
    ps.on("error", (e) => log(`entrada remota indisponível: ${e.message}`));
    const write = (line) => { if (ps.exitCode === null && ps.stdin.writable) ps.stdin.write(line + "\n"); };
    return {
      send(e) {
        if (e.t === "m") write(`m ${clamp(e.x)} ${clamp(e.y)}`);
        else if (e.t === "b") { if (e.x !== undefined) write(`m ${clamp(e.x)} ${clamp(e.y)}`); write(`b ${e.b | 0} ${e.down ? 1 : 0}`); }
        else if (e.t === "w") write(`w ${Math.round(-(Number(e.dy) || 0))} ${Math.round(Number(e.dx) || 0)}`);
        else if (e.t === "k") { const k = winKey(String(e.code || "")); if (k) write(`k ${k.vk} ${e.down ? 1 : 0} ${k.ext}`); }
        else if (e.t === "txt" && e.s) write(`t ${Buffer.from(String(e.s).slice(0, 20000), "utf8").toString("base64")}`);
      },
      close() { try { ps.stdin.end(); } catch { /* ignore */ } setTimeout(() => { try { ps.kill(); } catch { /* ignore */ } }, 1000); },
    };
  }
  if (process.platform === "linux" && spawnSync("which", ["xdotool"]).status === 0) {
    const geo = spawnSync("xdotool", ["getdisplaygeometry"], { encoding: "utf8" }).stdout.trim().split(/\s+/).map(Number);
    const [w, h] = geo.length === 2 && geo[0] ? geo : [1920, 1080];
    let chain = Promise.resolve();
    const run = (args) => { chain = chain.then(() => new Promise((r) => spawn("xdotool", args, { stdio: "ignore" }).on("close", r).on("error", r))); };
    let pendingMove = null;
    return {
      send(e) {
        if (e.t === "m") { if (!pendingMove) setTimeout(() => { const m = pendingMove; pendingMove = null; run(["mousemove", String(Math.round(m.x * w)), String(Math.round(m.y * h))]); }, 16); pendingMove = e; }
        else if (e.t === "b") { if (e.x !== undefined) run(["mousemove", String(Math.round(e.x * w)), String(Math.round(e.y * h))]); run([e.down ? "mousedown" : "mouseup", String([1, 2, 3][e.b] || 1)]); }
        else if (e.t === "w") { const n = Number(e.dy) || 0; if (n) run(["click", "--repeat", String(Math.min(10, Math.max(1, Math.round(Math.abs(n) / 100)))), n > 0 ? "5" : "4"]); }
        else if (e.t === "k") { const k = xKey(String(e.code || "")); if (k) run([e.down ? "keydown" : "keyup", k]); }
        else if (e.t === "txt" && e.s) run(["type", "--", String(e.s).slice(0, 20000)]);
      },
      close() {},
    };
  }
  log("Sem injeção de entrada nesta plataforma: a sessão será só de visualização.");
  return { send() {}, close() {} };
}

// ── Capture page (runs inside the hidden browser) ────────────────────────────

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>SisFlow — compartilhando tela</title></head>
<body style="font:14px sans-serif;background:#111;color:#ddd">SisFlow: tela compartilhada com o app. Feche esta janela para encerrar.
<script>
const base = location.pathname;
const post = (p, body) => fetch(base + p, { method: "POST", body: JSON.stringify(body) });
let queue = [], sending = false;
async function flush() {
  if (sending || !queue.length) return;
  sending = true; const batch = queue; queue = [];
  try { await post("/input", batch); } catch {}
  sending = false; flush();
}
(async () => {
  try {
    const { offer, iceServers } = await (await fetch(base + "/offer")).json();
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30, max: 30 }, cursor: "always" }, audio: false });
    const track = stream.getVideoTracks()[0];
    track.contentHint = "detail";
    const pc = new RTCPeerConnection({ iceServers });
    const sender = pc.addTrack(track, stream);
    let ended = false;
    const end = (why) => { if (ended) return; ended = true; try { pc.close(); } catch {} post("/end", { why }).finally(() => window.close()); };
    track.onended = () => end("captura encerrada");
    let lostTimer = null;
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === "failed" || s === "closed") end("conexão " + s);
      else if (s === "disconnected") lostTimer = lostTimer || setTimeout(() => end("conexão perdida"), 15000);
      else if (s === "connected") { clearTimeout(lostTimer); lostTimer = null; post("/state", { state: s }); }
    };
    pc.ondatachannel = (ev) => {
      const ch = ev.channel;
      ch.onopen = () => { const s = track.getSettings(); ch.send(JSON.stringify({ t: "info", width: s.width, height: s.height })); };
      ch.onmessage = (m) => { try { const e = JSON.parse(m.data); if (e.t === "bye") return end("encerrada pelo app"); queue.push(e); flush(); } catch {} };
      ch.onclose = () => end("app desconectou");
    };
    await pc.setRemoteDescription(offer);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    try { const p = sender.getParameters(); p.encodings = p.encodings && p.encodings.length ? p.encodings : [{}]; p.encodings[0].maxBitrate = 6000000; p.degradationPreference = "maintain-resolution"; await sender.setParameters(p); } catch {}
    await new Promise((r) => { if (pc.iceGatheringState === "complete") return r(); const t = setTimeout(r, 5000); pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); r(); } }; });
    await post("/answer", pc.localDescription);
    setTimeout(() => { if (pc.connectionState !== "connected") end("o app não conectou"); }, 60000);
  } catch (e) { post("/answer", { error: String(e && e.message || e) }); }
})();
</script></body></html>`;

function readBody(req, max = 2_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > max) { reject(new Error("too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/**
 * Answers an app's offer and keeps the session running in the background. Resolves with the SDP answer as soon as the
 * hidden browser produced it; the stream then flows peer to peer until either side closes.
 */
export async function startScreenSession({ offer, iceServers, viewer, log = console.log, config = {} }) {
  const support = screenSupport(config);
  if (!support.ok) throw new Error(`Compartilhamento de tela indisponível nesta máquina: ${support.reason}`);
  if (!offer || offer.type !== "offer" || typeof offer.sdp !== "string") throw new Error("Oferta WebRTC inválida.");
  const browser = findBrowser(config);
  const secret = crypto.randomBytes(18).toString("hex");
  const base = `/s/${secret}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "sisflow-screen-"));
  const injector = createInjector(log);
  let child = null;
  let answerResolve;
  const answerP = new Promise((r) => { answerResolve = r; });
  let closed = false;

  const server = http.createServer(async (req, res) => {
    const url = req.url || "";
    if (!url.startsWith(base)) { res.statusCode = 404; return res.end(); }
    const p = url.slice(base.length);
    try {
      if (req.method === "GET" && (p === "" || p === "/")) { res.setHeader("content-type", "text/html; charset=utf-8"); return res.end(PAGE); }
      if (req.method === "GET" && p === "/offer") { res.setHeader("content-type", "application/json"); return res.end(JSON.stringify({ offer, iceServers: iceServers?.length ? iceServers : DEFAULT_ICE })); }
      const body = await readBody(req);
      if (p === "/answer") answerResolve(JSON.parse(body));
      else if (p === "/input") { for (const e of JSON.parse(body)) injector.send(e); }
      else if (p === "/state") log(`🖥  Tela conectada${viewer ? ` com ${viewer}` : ""}.`);
      else if (p === "/end") { const why = JSON.parse(body || "{}").why; setTimeout(() => close(why), 300); }
      res.end("ok");
    } catch { res.statusCode = 400; res.end(); }
  });

  function close(why) {
    if (closed) return;
    closed = true;
    sessions.delete(close);
    log(`🖥  Sessão de tela encerrada${why ? ` (${why})` : ""}.`);
    injector.close();
    try { server.close(); } catch { /* ignore */ }
    try { child?.kill(); } catch { /* ignore */ }
    setTimeout(() => fs.rm(profile, { recursive: true, force: true }, () => {}), 3000);
  }
  sessions.add(close);

  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const pageUrl = `http://127.0.0.1:${server.address().port}${base}`;
  child = spawn(browser, [
    `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-sync",
    "--auto-select-desktop-capture-source=Entire screen", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
    "--window-position=-32000,-32000", "--window-size=480,200", `--app=${pageUrl}`,
  ], { stdio: "ignore", windowsHide: false });
  child.on("exit", () => close("navegador fechado"));
  child.on("error", (e) => { answerResolve({ error: e.message }); close(); });

  log(`🖥  Pedido de tela${viewer ? ` de ${viewer}` : ""}: preparando a conexão…`);
  const answer = await Promise.race([answerP, new Promise((r) => setTimeout(() => r({ error: "o navegador não respondeu a tempo" }), ANSWER_TIMEOUT_MS))]);
  if (!answer || answer.error || answer.type !== "answer") {
    close("falhou");
    throw new Error(`Não consegui iniciar a captura de tela: ${answer?.error || "resposta inválida"}`);
  }
  return { answer: { type: answer.type, sdp: answer.sdp }, platform: process.platform };
}

export function stopAllScreenSessions() { for (const close of [...sessions]) close("runner encerrado"); }
