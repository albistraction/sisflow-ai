# Acesso remoto às máquinas dos runners

## Tela pelo app (WebRTC, padrão)

Runner 0.3.0+: **Acessar máquina → Ver e controlar a tela** (no run ou em Máquinas). Sem servidor extra e sem RustDesk.

- O app cria uma oferta WebRTC e manda pela fila de comandos (`POST /ai/runners/{id}/screen`, comando `SCREEN`,
  só para o dono do runner ou admin). O runner abre um Edge/Chrome escondido (perfil temporário) que captura a tela
  (`getDisplayMedia` com `--auto-select-desktop-capture-source`), responde a oferta e transmite **direto** ao navegador
  (STUN do Google/Cloudflare; a imagem não passa pelo SisFlow).
- Mouse/teclado vão por um data channel e são injetados com `SendInput` (Windows, PowerShell residente) ou `xdotool` (Linux).
  "Colar texto" digita um texto via Unicode. macOS ainda não.
- Desligar numa máquina: `sisflow-agent config set screenSharing false`. Navegador: `config set browserPath <exe>`.
- Limites: sem TURN, redes com NAT simétrico/UDP bloqueado não conectam (a tela avisa). Ctrl+Alt+Del, tela de bloqueio
  e janelas de UAC (área de trabalho segura) não são alcançáveis; o runner precisa rodar na sessão do usuário logado.

## RustDesk (opcional)


O objetivo é **não precisar entrar na máquina do runner**: tudo do dia a dia é feito pelo app. A tela da máquina, via RustDesk, fica para quando algo der errado.

| Preciso de… | Onde no app | Como funciona |
|---|---|---|
| Ver o que a IA mudou | Run → **Alterações** | Diff salvo pelo runner a cada passo que mexe no código e no fim do run; continua disponível com a máquina desligada. "Atualizar da máquina" pede o diff ao vivo. |
| Navegar nas pastas / abrir arquivos | Run → **Arquivos** | O app pede ao runner que executou o run (comando `WS_TREE`/`WS_FILE`). Se o worktree já foi removido (run com sucesso), lê da branch no clone. |
| Corrigir algo à mão | Run → Arquivos → **Editar** → Salvar → **Commit** | `WS_WRITE` grava no worktree (recriado a partir da branch, se preciso); `WS_COMMIT` faz `add -A`, commit e push com o token salvo no SisFlow. O PR aberto atualiza sozinho. |
| Pedir mudança à IA | Run → **Pedir ajuste** | Novo run na mesma branch, worktree e sessão do Claude, com a instrução; commit e push no final. |
| Ver a tela da máquina | Run → **Acessar máquina**, ou **Máquinas** | RustDesk pelo servidor privado: embutido no app, em nova aba (web client) ou no app RustDesk (`rustdesk://<id>`). |

Regras: ler arquivos e diffs → quem vê o run; editar, commit e ajuste → quem iniciou o run ou moderador, só com o run terminado; o runner recusa escrita num workspace com run em andamento e qualquer caminho fora do worktree (ou dentro de `.git`).

## Servidor RustDesk privado

1. Numa VM com IP público (o Railway não serve: o RustDesk usa UDP), abra TCP 21115–21117, UDP 21116, 80 e 443, e aponte um DNS (`rustdesk.suaempresa.com`).
2. `cd deploy/rustdesk && RUSTDESK_DOMAIN=rustdesk.suaempresa.com docker compose up -d`.
3. A chave pública fica em `deploy/rustdesk/data/id_ed25519.pub`.
4. Web client (para abrir no navegador): o RustDesk Server Pro já serve um em `/web`; com o servidor open source, use um build do web client em que você confie e aponte `WEBCLIENT_UPSTREAM` para ele. O Caddy entrega HTTPS e os WebSockets `/ws/id` e `/ws/relay` que o cliente web exige.
5. No SisFlow: **Esteira de IA → Configurar → Acesso remoto** — servidor de ID, relay, chave, URL do web client e o modelo de link (padrão `{webClient}/#/{id}`; ajuste ao formato do seu web client).

## Na máquina do runner

```bash
# instale o RustDesk (https://rustdesk.com)
sisflow-agent rustdesk setup     # aplica o servidor privado (string de configuração) ou mostra os valores para colar
# RustDesk → Segurança → defina uma senha permanente (acesso sem alguém clicar em "aceitar")
sisflow-agent rustdesk id        # confere o ID
sisflow-agent monitor            # informa o ID ao app a cada minuto (Máquinas)
```

Se o ID não for detectado: `sisflow-agent config set rustdeskId <id>` (e `rustdeskPath` se o executável estiver em outro lugar).

## API

- Runner: `POST /agent/v1/runner/hello` (nome, SO, versão, RustDesk ID, hosts do gh), `POST /agent/v1/runs/{id}/diff`, `GET /agent/v1/remote-access`; comandos `WS_TREE`, `WS_FILE`, `WS_DIFF`, `WS_WRITE`, `WS_COMMIT` chegam por `/commands/claim` só para o token **e** a máquina que executou o run.
- App: `GET /ai/runners`, `GET /ai/runs/{id}/runner`, `GET|PUT /ai/remote-access` (PUT: admin), `POST /ai/runs/{id}/workspace/{tree|file|diff|write|commit}` + `GET /ai/workspace-commands/{id}`, `GET /ai/runs/{id}/diff`, `POST /ai/runs/{id}/followup`.

## Por que não roda no Railway

Testado em 06/12/2026: o hbbs open-source só aceita o registro das máquinas (`RegisterPk`/`RegisterPeer`) por **UDP 21116**.
Por TCP/WebSocket ele responde `NOT_SUPPORT` (`handle_tcp` em `rendezvous_server.rs`), então um servidor só com WebSocket
(Railway, Render, Fly sem UDP dedicado) sobe, mas nenhuma máquina consegue se registrar. Use uma VM com UDP liberado
(ou o RustDesk Server Pro, que registra por TCP).

Obs.: para o cliente usar `wss://host/ws/id` em vez de `ws://`, a opção `api-server` precisa começar com `https://`.
