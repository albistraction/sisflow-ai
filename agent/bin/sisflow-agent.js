#!/usr/bin/env node
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { loadConfig, saveConfig, CONFIG_FILE } from "../src/config.js";
import { createClient } from "../src/api.js";
import { resolveClaude, which } from "../src/proc.js";

const HELP = `sisflow-agent — runner da esteira de IA do SisFlow

Uso:
  sisflow-agent login --url https://seu-sisflow.up.railway.app --token sfa_...
  sisflow-agent monitor [--once] [--concurrency N] [--poll S]   busca tarefas e executa com Claude Code
  sisflow-agent mcp                                             servidor MCP (stdio) para o Claude Code
  sisflow-agent repos scan [pasta ...]                          acha os clones e cria/liga projetos no SisFlow
  sisflow-agent repos add <repositorio|url> <caminho-do-clone>  mapeia manualmente um repositório → clone local
  sisflow-agent repos list
  sisflow-agent config set <chave> <valor>                      ex.: reposDir, allowShell, pollSeconds, claudePath
  sisflow-agent install-mcp                                     registra o MCP no Claude Code (escopo user)
  sisflow-agent pr-checks <url-do-pr> [--json]                  lê a pipeline do pull request (gh / az) como o card mostra
  sisflow-agent kb profile <arquivos|pastas|globs...>           perfil estrutural de um formato desconhecido (ex.: XML do banco)
  sisflow-agent kb validate <arquivo>                           confere schema canônico, receita ou modelo de documentação
  sisflow-agent doctor                                          verifica token, git, Claude Code e repositórios
  sisflow-agent rustdesk [id|setup]                             ID do RustDesk desta máquina / aplica o servidor privado do SisFlow

Config: ${CONFIG_FILE} (SISFLOW_URL e SISFLOW_TOKEN sobrescrevem).`;

function flag(args, name) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

const [command, ...args] = process.argv.slice(2);
const config = loadConfig();

try {
  switch (command) {
    case "login": {
      const url = flag(args, "url") || config.url;
      const token = flag(args, "token") || process.env.SISFLOW_TOKEN;
      if (!url || !token) throw new Error("Informe --url e --token (gere o token em Esteira de IA → Tokens).");
      const next = { ...config, url: url.replace(/\/+$/, ""), token };
      const me = await createClient(next).me();
      saveConfig(next);
      console.log(`✔ Conectado como token "${me.tokenName}"${me.customerName ? ` (cliente ${me.customerName})` : ""}. Config salva em ${CONFIG_FILE}.`);
      console.log("Próximo: sisflow-agent repos scan <pasta-dos-seus-projetos>  e  sisflow-agent monitor");
      break;
    }
    case "monitor": {
      const { monitor } = await import("../src/monitor.js");
      if (flag(args, "concurrency")) config.concurrency = Math.max(1, Number(flag(args, "concurrency")));
      if (flag(args, "poll")) config.pollSeconds = Math.max(3, Number(flag(args, "poll")));
      await monitor(config, { once: args.includes("--once") });
      break;
    }
    case "mcp": {
      const { startMcp } = await import("../src/mcp.js");
      await startMcp(config);
      break;
    }
    case "repos": {
      if (args[0] === "scan") {
        const { findClones } = await import("../src/scan.js");
        const dirs = args.slice(1).filter((a) => !a.startsWith("--"));
        const roots = (dirs.length ? dirs : config.scanRoots.length ? config.scanRoots : [process.cwd()]).map((d) => path.resolve(d));
        for (const d of roots) if (!fs.existsSync(d)) throw new Error(`Pasta não encontrada: ${d}`);
        console.log(`Procurando clones git em ${roots.join(", ")}…`);
        const clones = await findClones(roots, { depth: Number(flag(args, "depth") || 3) });
        if (!clones.length) { console.log("Nenhum clone com remote origin reconhecido (GitHub, GitHub Enterprise ou Azure Repos)."); break; }
        const results = await createClient(config).scan(clones.map((c) => ({ remoteUrl: c.remoteUrl, folder: path.basename(c.path), defaultBranch: c.defaultBranch || undefined })));
        const bySlug = new Map(clones.map((c) => [c.ref.slug, c]));
        for (const c of clones) config.repos[c.ref.slug] = c.path;
        config.scanRoots = [...new Set([...config.scanRoots, ...roots])];
        saveConfig(config);
        const created = results.filter((r) => r.status === "CREATED").length;
        for (const r of results) {
          const local = bySlug.get(r.slug)?.path || "";
          const mark = r.status === "CREATED" ? "＋" : r.status === "LINKED" ? "✔" : "✖";
          const what = r.status === "INVALID" ? r.message : `${r.projectKey} · ${r.projectName}${r.status === "CREATED" ? " (projeto criado)" : ""}`;
          console.log(`${mark} ${r.slug || r.remoteUrl}  →  ${what}${local ? `
    ${local}` : ""}`);
        }
        console.log(`
${results.length} repositório(s): ${created} projeto(s) criado(s). Clones mapeados em ${CONFIG_FILE}.`);
        const ghe = [...new Set(clones.filter((c) => c.ref.provider === "GITHUB_ENTERPRISE").map((c) => c.ref.host))];
        if (ghe.length) {
          const { ghHosts } = await import("../src/gh.js");
          const logged = await ghHosts();
          for (const h of ghe.filter((h) => !logged.includes(h))) console.log(`⚠ Para abrir PRs em ${h} rode: gh auth login --hostname ${h}`);
        }
        break;
      }
      if (args[0] === "add") {
        const [, name, dir] = args;
        if (!name || !dir) throw new Error("Uso: sisflow-agent repos add <repositorio> <caminho>");
        const abs = path.resolve(dir);
        if (!fs.existsSync(path.join(abs, ".git"))) throw new Error(`${abs} não é um clone git.`);
        const { parseRemote } = await import("../src/repo-ref.js");
        const key = parseRemote(name)?.slug || name;
        config.repos[key] = abs;
        saveConfig(config);
        console.log(`✔ ${key} → ${abs}`);
      } else {
        for (const [k, v] of Object.entries(config.repos)) console.log(`${k} → ${v}`);
        if (config.reposDir) console.log(`(fallback) reposDir: ${config.reposDir}/<repositorio>`);
        if (config.scanRoots.length) console.log(`pastas varridas: ${config.scanRoots.join(", ")}`);
        console.log(`clones automáticos: ${config.autoClone === false ? "desligados" : config.clonesDir}`);
      }
      break;
    }
    case "config": {
      if (args[0] !== "set" || args.length < 3) throw new Error("Uso: sisflow-agent config set <chave> <valor>");
      const [, key, raw] = args;
      if (key === "token" || key === "url") throw new Error("Use sisflow-agent login para url/token.");
      const value = raw === "true" ? true : raw === "false" ? false : /^\d+$/.test(raw) ? Number(raw) : raw;
      config[key] = value;
      saveConfig(config);
      console.log(`✔ ${key} = ${JSON.stringify(value)}`);
      break;
    }
    case "pr-checks": {
      const url = args.find((a) => !a.startsWith("--"));
      if (!url) throw new Error("Uso: sisflow-agent pr-checks <url-do-pr> [--json]");
      const { fetchPrChecks, describeChecks } = await import("../src/pr-checks.js");
      const snapshot = await fetchPrChecks(url);
      console.log(args.includes("--json") ? JSON.stringify(snapshot, null, 2) : `${snapshot.status}\n${describeChecks(snapshot)}`);
      if (snapshot.status === "FAILED") process.exitCode = 1;
      break;
    }
    case "kb": {
      const { runKb } = await import("../src/kb/cli.js");
      await runKb(args);
      break;
    }
    case "install-mcp": {
      const { cmd, shell } = resolveClaude(config);
      const bin = fileURLToPath(import.meta.url);
      const { run } = await import("../src/proc.js");
      const res = await run(cmd, ["mcp", "add", "--scope", "user", "sisflow", "--", shell ? `"${process.execPath}"` : process.execPath, shell ? `"${bin}"` : bin, "mcp"], { shell });
      process.stdout.write(res.stdout || res.stderr);
      break;
    }
    case "rustdesk": {
      const { rustdeskId, rustdeskCandidates } = await import("../src/remote.js");
      const exe = rustdeskCandidates(config)[0];
      if (args[0] === "setup") {
        const ra = await createClient(config).remoteAccess();
        if (!ra?.configured) throw new Error("O servidor RustDesk ainda não foi configurado no SisFlow (Esteira de IA → Configurar → Acesso remoto).");
        if (!exe) throw new Error("RustDesk não encontrado. Instale em https://rustdesk.com (ou config set rustdeskPath <caminho>).");
        if (ra.configString) {
          const { run } = await import("../src/proc.js");
          const res = await run(exe, ["--config", ra.configString], { timeoutMs: 30_000 });
          if (res.code !== 0) throw new Error(`rustdesk --config falhou (rode este terminal como administrador): ${(res.stderr || res.stdout).trim()}`);
          console.log("✔ Servidor privado aplicado no RustDesk desta máquina.");
        } else {
          console.log("Configure no RustDesk desta máquina: Configurações → Rede → Servidor de ID/Relay:");
        }
        console.log(`  Servidor de ID: ${ra.idServer || "-"}
  Servidor de relay: ${ra.relayServer || "-"}
  Servidor de API: ${ra.apiServer || "-"}
  Chave: ${ra.publicKey || "-"}`);
        console.log("Defina também uma senha permanente (Segurança → Senha permanente) para o acesso sem confirmação.");
        break;
      }
      const id = await rustdeskId(config);
      if (!id) throw new Error(exe ? `Não consegui ler o ID com ${exe} --get-id. Defina manualmente: sisflow-agent config set rustdeskId <id>` : "RustDesk não encontrado nesta máquina.");
      console.log(`RustDesk ID: ${id}${exe ? ` (${exe})` : " (config)"}`);
      break;
    }
    case "doctor": {
      const ok = (m) => console.log(`✔ ${m}`);
      const bad = (m) => console.log(`✖ ${m}`);
      try { const me = await createClient(config).me(); ok(`API ${config.url} · token "${me.tokenName}"`); } catch (e) { bad(`API: ${e.message}`); }
      { const { screenSupport, findBrowser } = await import("../src/screen.js"); const sc = screenSupport(config);
        (sc.ok ? ok : bad)(`Tela pelo app: ${sc.ok ? `sim, via ${findBrowser(config)}` : "não"}${sc.reason ? ` (${sc.reason})` : ""}`); }
      which("git").length ? ok("git encontrado") : bad("git não encontrado no PATH");
      try { ok(`Claude Code: ${resolveClaude(config).cmd}`); } catch (e) { bad(e.message); }
      if (which("gh").length) {
        const { ghHosts } = await import("../src/gh.js");
        const hosts = await ghHosts();
        hosts.length ? ok(`gh logado em: ${hosts.join(", ")}`) : bad("gh instalado mas sem login (gh auth login [--hostname host])");
      } else console.log("· gh não instalado (necessário para GitHub Enterprise na VPN ou PRs sem token salvo)");
      for (const [k, v] of Object.entries(config.repos)) fs.existsSync(path.join(v, ".git")) ? ok(`repo ${k} → ${v}`) : bad(`repo ${k} → ${v} não é um clone git`);
      {
        const { rustdeskId } = await import("../src/remote.js");
        const id = await rustdeskId(config);
        id ? ok(`RustDesk ID ${id} (acesso remoto pelo app)`) : console.log("· RustDesk não encontrado (opcional: acesso remoto à máquina pelo app)");
      }
      console.log(`· allowShell=${config.allowShell} · concorrência=${config.concurrency} · worktrees em ${config.worktreesDir} · host ${os.hostname()}`);
      break;
    }
    default:
      console.log(HELP);
      if (command && command !== "help" && command !== "--help") process.exitCode = 1;
  }
} catch (e) {
  console.error(`✖ ${e.message}`);
  process.exitCode = 1;
}
