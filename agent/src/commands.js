import { ghHosts, listRepos, createRepo } from "./gh.js";
import { handleWorkspaceCommand } from "./remote.js";
import { startScreenSession } from "./screen.js";
import { sleep } from "./api.js";
import { fetchPrChecks } from "./pr-checks.js";
import { setGitCredential } from "./proc.js";

/**
 * Serves runner commands: work the SisFlow server cannot reach, such as listing or creating repositories on a
 * GitHub Enterprise behind a VPN. Only hosts this machine's gh is logged in to are claimed.
 */
export async function commandLoop(api, { isStopping, intervalMs = 2000, log = console.log, config = {} } = {}) {
  let hosts = await ghHosts();
  let refreshedAt = Date.now();
  if (hosts.length) log(`Atendendo pedidos do app para: ${hosts.join(", ")} (gh)`);
  while (!isStopping()) {
    if (Date.now() - refreshedAt > 5 * 60_000) { hosts = await ghHosts(); refreshedAt = Date.now(); }
    // Always poll: besides gh hosts, the app sends this runner requests about its own workspaces (files, diff, commit).
    try {
      const cmd = await api.claimCommand(hosts);
      if (cmd) { await handle(api, cmd, log, config); continue; }
    } catch (e) {
      if (e.status === 404) return; // server without runner commands
      log(`Falha ao buscar pedidos do app: ${e.message}`);
    }
    await sleep(intervalMs);
  }
}

export async function handle(api, cmd, log = console.log, config = {}) {
  try {
    let result;
    if (cmd.type === "LIST_REPOS") {
      log(`↻ Listando repositórios de ${cmd.host} para o app…`);
      result = { repos: await listRepos(cmd.host) };
    } else if (cmd.type === "CREATE_REPO") {
      log(`＋ Criando repositório ${cmd.payload?.name} em ${cmd.host}…`);
      result = { repo: await createRepo(cmd.host, cmd.payload || {}) };
    } else if (cmd.type === "SCREEN") {
      const p = cmd.payload || {};
      result = await startScreenSession({ offer: p.offer, iceServers: p.iceServers, viewer: p.viewer, log, config });
    } else if (cmd.type === "PR_CHECKS") {
      // "Atualizar" on the card: read the pull request's pipeline here and report it on the run.
      const p = cmd.payload || {};
      log(`↻ Lendo a pipeline do PR ${p.url} para o app…`);
      if (cmd.gitCredential?.token) setGitCredential(cmd.gitCredential.host, cmd.gitCredential.token);
      const snapshot = await (config.fetchPrChecks || fetchPrChecks)(p.url);
      await api.prChecks(p.runId, snapshot);
      result = { status: snapshot.status };
    } else if (String(cmd.type).startsWith("WS_")) {
      result = await handleWorkspaceCommand(api, cmd, log, config);
    } else {
      throw new Error(`Pedido desconhecido: ${cmd.type}`);
    }
    await api.commandResult(cmd.id, { ok: true, result });
  } catch (e) {
    log(`✖ ${e.message}`);
    await api.commandResult(cmd.id, { ok: false, error: e.message.slice(0, 2000) }).catch(() => {});
  }
}
