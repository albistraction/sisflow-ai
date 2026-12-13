import fs from "node:fs";
import { createClient, sleep } from "./api.js";
import { executeRun } from "./executor.js";
import { commandLoop } from "./commands.js";
import { helloLoop } from "./remote.js";
import { ghHosts } from "./gh.js";
import { screenSupport, stopAllScreenSessions } from "./screen.js";

const VERSION = (() => {
  try { return JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")).version; } catch { return ""; }
})();

/** Runs at the same time: the limit set in the app for this machine, capped by a local concurrency when one is set. */
export function runLimit(config) {
  const server = config.serverMaxRuns || 1;
  return config.concurrency > 0 ? Math.min(config.concurrency, config.serverMaxRuns || config.concurrency) : server;
}

/** Polls the pipeline for queued runs and executes them (up to runLimit at a time; the server enforces it too). */
export async function monitor(config, { once = false } = {}) {
  const api = createClient(config);
  const me = await api.me();
  console.log(`SisFlow runner "${config.runnerName}" conectado a ${config.url} (token "${me.tokenName}"${me.tenantWide ? ", tenant inteiro" : ""}${me.customerName ? `, cliente ${me.customerName}` : ""}).`);
  console.log(`Buscando tarefas a cada ${config.pollSeconds}s · runs ao mesmo tempo: ${config.concurrency > 0 ? `até ${config.concurrency} (local)` : "o limite definido em Máquinas"} · Ctrl+C para sair.`);

  const active = new Set();
  let stopping = false;
  process.on("exit", stopAllScreenSessions);
  process.on("SIGINT", () => {
    stopAllScreenSessions();
    if (stopping || !active.size) process.exit(0);
    stopping = true;
    console.log(`\nAguardando ${active.size} run(s) em andamento terminar… (Ctrl+C de novo para forçar)`);
  });

  const screen = screenSupport(config);
  console.log(screen.ok ? `Tela: o dono deste runner pode ver e controlar esta máquina pelo app${screen.reason ? ` (${screen.reason})` : ""}.`
    : `Tela pelo app indisponível: ${screen.reason}.`);

  // Requests from the app that only this machine can serve (GitHub Enterprise behind a VPN), in parallel with runs.
  const commands = once ? null : commandLoop(api, { isStopping: () => stopping, config }).catch((e) => console.error(`Pedidos do app: ${e.message}`));
  // Online status + RustDesk ID for "Máquinas" in the app.
  const hello = once ? null : helloLoop(api, config, { isStopping: () => stopping, ghHosts, version: VERSION }).catch(() => {});

  let idleLogged = false;
  while (!stopping) {
    if (active.size < runLimit(config)) {
      let run = null;
      try {
        run = await api.claim(config.runnerName);
      } catch (e) {
        console.error(`Falha ao buscar tarefas: ${e.message}`);
        if (e.status === 401) throw new Error("Token inválido ou revogado. Gere outro e rode sisflow-agent login.");
      }
      if (run && typeof run.id !== "string") {
        // A malformed payload (e.g. server/runner version mismatch) must not be executed with undefined fields.
        throw new Error(`O servidor devolveu um run sem id (formato inesperado): ${JSON.stringify(run).slice(0, 200)}`);
      }
      if (run) {
        idleLogged = false;
        console.log(`\n▶ ${run.itemKey} · ${run.title} · workflow "${run.workflowName}"`);
        const p = executeRun(api, config, run).finally(() => active.delete(p));
        active.add(p);
        if (once) { await p; return; }
        continue; // try to fill remaining slots immediately
      }
      if (!idleLogged && !active.size) { console.log("Fila vazia. Aguardando você dar play em um card…"); idleLogged = true; }
      if (once && !active.size) return;
    }
    await sleep(config.pollSeconds * 1000);
  }
  await Promise.allSettled([...active, commands, hello].filter(Boolean));
}
