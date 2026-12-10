# Esteira de IA

Fluxo: **card → play → run na fila → runner local assume → workflow executa com Claude Code → PR + card atualizado**.

## Peças

| Peça | Onde | Responsabilidade |
|---|---|---|
| `ai/` (ticket-service) | `src/main/java/io/snortexware/sisflow/ai` | tokens, conexões ADO, workflows, runs, eventos, API do runner |
| UI | `frontend/src/pages/app/ai`, `components/ai` | Play no card e na lista do ADO, monitor ao vivo, configuração |
| Runner | `agent/` | `monitor` (claim + execução), `mcp` (ferramentas para o Claude), CLI |
| Migrations | `V028__ai_pipeline.sql`, `V030__ai_repositories_git_accounts.sql` | tokens, conexões ADO, workflows, runs e eventos; contas Git, repositórios, comandos do runner |

## Cards, repositórios e runners

Três coisas separadas (plano em `docs/PLAN_REPOSITORIES.md`):

| Conceito | O que é |
|---|---|
| **Cliente** | cadastro existente; agrupa projetos (ex.: "Empresa X", "Pessoal") |
| **Token de IA** | por usuário + cliente (opcional). O runner só assume runs dos projetos desse cliente |
| **Conta Git** (por usuário) | `github.com`: token cifrado, o **servidor** lista/cria repos e abre PRs. Outros hosts (GitHub Enterprise na VPN): nada é salvo, o **runner** faz tudo com o `gh` local |
| **Repositório** | `scm_integrations`, ligado a um projeto, identificado pelo slug `host/owner/repo` (Azure Repos: `dev.azure.com/org/projeto/repo`) |
| **Conexão ADO** | fonte de cards; aponta para 1 projeto do SisFlow |

Resolução de um play: card → projeto (do card, ou da conexão ADO) → repositório padrão do projeto (ou o escolhido no Play) → runs só para runners do cliente do projeto. Sem repositório resolvido, vale o comportamento antigo (nome livre + repositório padrão da conexão ADO).

Configuração mínima: gerar o token (com cliente) → `sisflow-agent login` → `sisflow-agent repos scan <pasta>` (cada clone vira projeto do cliente, ou é ligado ao projeto que já tem o repositório) → `sisflow-agent monitor`. Para GitHub Enterprise: `gh auth login --hostname <host>` na máquina com VPN.

Quem abre o PR (`pullRequestVia`): **SERVER** para Azure Repos (PAT da conexão) e para GitHub com token salvo; **RUNNER** (`gh pr create`) para GitHub Enterprise e para contas sem token. Listar/criar repositórios de contas RUNNER vira um **comando de runner** (`runner_commands`): o app enfileira, um runner logado naquele host (gh) executa e devolve; sem runner online em 45 s o pedido expira com instrução.

Clone local: o runner procura `repos[slug]`, depois varre `scanRoots`, e se não achar faz `git clone` em `~/.sisflow/repos/<host>/<owner>/<repo>` (desligue com `config set autoClone false`).

## Ciclo de vida do run

`QUEUED → CLAIMED → RUNNING ⇄ WAITING_APPROVAL → SUCCEEDED | FAILED | CANCELED`

- O workflow é **copiado** para o run no play (editar o workflow não afeta runs em andamento).
- O runner manda heartbeat a cada 20 s. Sem heartbeat por `AI_RUNNER_STALE_MINUTES` (10), o run vira `FAILED` e pode ser repetido.
- Cancelar no app interrompe o Claude no próximo heartbeat; o worktree fica preservado.
- **Tentar novamente** continua do passo que falhou (ou foi cancelado): os passos anteriores aparecem como aproveitados, o runner reusa o worktree da tentativa anterior (ou recria a partir da branch no remote) e retoma a mesma sessão do Claude. "Recomeçar do primeiro passo" (seta ao lado do botão) roda tudo de novo. Sem o trabalho anterior na máquina nem no remote, o runner recomeça do início e avisa no log.
- Um card só pode ter um run ativo por pessoa.

## Passos de workflow

| Tipo | Campos | Comportamento |
|---|---|---|
| `AGENT` | `prompt`, `permissionMode`, `model`, `timeoutMinutes` | `claude -p` no worktree. Passos seguintes retomam a mesma sessão (`--resume`), então o agente lembra do plano/implementação. |
| `SHELL` | `command` | Roda no worktree. **Desligado por padrão** no runner (`sisflow-agent config set allowShell true`). |
| `GIT_COMMIT` | `message` | `git add -A` + commit. Em cards ADO adiciona `AB#<id>` à mensagem. |
| `GIT_PUSH` | — | `push --force-with-lease` da branch do card. |
| `OPEN_PR` | `message`, `draft`, `targetBranch` | Ordem: **servidor** (token do GitHub salvo em Contas Git, ou PAT da conexão ADO para Azure Repos) → **MCP do GitHub** no runner (opção do workflow ou servidor MCP com "github" no nome em `mcpServers`; o Claude chama `create_pull_request`) → **`gh pr create`** → falha dizendo o que configurar. Se o MCP falhar e houver `gh`, tenta o `gh`. |
| `SET_STATE` | `state` | ADO: estado literal ou `{active}/{review}/{done}` da conexão. SisFlow: nome do status ou categoria. |
| `COMMENT` | `message` | Comentário no work item ADO ou nota interna no card SisFlow. |
| `APPROVAL` | `message` | Pausa até alguém clicar em **Aprovar** no run. |
| `FOLDER_ACCESS` | `folder`, `subfolder` | **Liberar pasta**: os passos `AGENT` seguintes podem ler e editar uma pasta do usuário fora do projeto (`--add-dir`). `folder`: `DOCUMENTS`, `DOWNLOADS`, `DESKTOP`, `PICTURES`, `VIDEOS`, `MUSIC` ou `HOME`, resolvida na máquina do runner para quem o executa (no Windows, onde a pasta realmente está, inclusive OneDrive). `subfolder` opcional, relativa, sem `..`; a pasta precisa existir. Ao retomar um run depois desse passo, a pasta é liberada de novo. |

Todos aceitam `continueOnError`. Placeholders: `{key} {title} {branch} {baseBranch} {repository} {workItemId} {summary} {prUrl} {runUrl}` (`{summary}` = última resposta do agente).

Opção **MCP do GitHub** (`githubMcp`): o runner adiciona `@modelcontextprotocol/server-github` ao MCP do run com o token da conta Git **do dono do token do runner** (nunca de outra pessoa); só para contas com token salvo.

Opção **Trabalhar numa branch do repositório** (`useWorktree`, ligada por padrão): desligada, o run não usa repositório nem branch. O runner cria uma pasta vazia só do run (`<worktreesDir>/_sem-branch/<card>-<id>`), reaproveitada em "Tentar novamente", e o Claude trabalha nela. Serve para fluxos só de teste (montar ambiente, testar, relatar). Sem branch, `GIT_COMMIT`, `GIT_PUSH`, `OPEN_PR` e `PR_CHECKS` são recusados ao salvar (`WORKFLOW_STEP_NEEDS_BRANCH`) e no runner.

Configurações do workflow: `permissionMode` (`acceptEdits`, `auto`, `plan`, `dontAsk`, `bypassPermissions`), `allowedTools` (passado a `--allowedTools`; headless não consegue pedir permissão), `model`, `branchPattern` (`ai/{key}-{slug}`), `systemPrompt` e `mcpServers` (formato do Claude Code, mesclado com o MCP `sisflow`).

## Workspace remoto e acesso à máquina

Cada run tem as abas **Atividade**, **Alterações** (diff salvo pelo runner, atualizável ao vivo) e **Arquivos** (pastas e arquivos do worktree na máquina do runner, com edição, salvar e commit + push). **Pedir ajuste** cria um run de continuação na mesma branch, worktree e sessão do Claude. **Acessar máquina** abre o RustDesk do runner pelo servidor privado do tenant (embutido, nova aba ou app). A página **Máquinas** lista os runners com status e o run atual. Guia completo e montagem do servidor RustDesk: `docs/REMOTE_ACCESS.md` (migration `V032__ai_remote_workspace.sql`).

## Segurança

- Token do runner `sfa_…`: aleatório (256 bits), guardado só como SHA-256, revogável, opcionalmente com expiração.
- Tokens `sfa_` **só** funcionam em `/agent/v1/**`, e `/agent/v1/**` **só** aceita `sfa_` (cookie/JWT não). Um token vazado não opera o resto do produto.
- Um runner só enxerga os runs que ele assumiu; só assume runs do dono do token (ou de todos, se for token compartilhado criado por admin).
- Com token salvo em Contas Git, o payload do run leva esse token (`gitCredential`) **só para o runner do próprio dono**: o runner configura um credential helper por comando para o git (fetch/push/clone) e `GH_TOKEN` para o `gh`, sem login na máquina e sem gravar nada em disco. O git do runner nunca abre prompt de senha.
- Tokens do GitHub cifrados com AES-GCM; o servidor só chama `api.github.com` (e hosts em `GITHUB_ALLOWED_HOSTS`). Qualquer outro host é tratado como RUNNER e nenhum token é guardado para ele.
- PAT do ADO cifrado com AES-GCM (`APP_ENCRYPTION_SECRET`), nunca retorna pela API. Hosts ADO em allowlist (`dev.azure.com`, `*.visualstudio.com`, `ADO_ALLOWED_HOSTS`), HTTPS obrigatório, sem redirects.
- Políticas: conexões ADO → admin; workflows → moderador; runs/tokens → desenvolvedor.
- O código executa **na máquina do runner** com as permissões configuradas no workflow. Use `bypassPermissions` apenas em máquinas/containers descartáveis.

## API do runner (`/api/agent/v1`, header `Authorization: Bearer sfa_…`)

| Método | Rota | Uso |
|---|---|---|
| GET | `/me` | valida o token |
| POST | `/runs/claim` | próximo run da fila (204 se vazio) |
| GET | `/runs/{id}` | payload completo (contexto, workflow, ADO) |
| POST | `/runs/{id}/heartbeat` | mantém vivo; devolve status (cancelamento/aprovação) |
| POST | `/runs/{id}/events` | até 100 eventos por chamada |
| POST | `/runs/{id}/steps/{i}` | `STARTED/SUCCEEDED/FAILED/SKIPPED` |
| POST | `/runs/{id}/approval` | entra em `WAITING_APPROVAL` |
| POST | `/runs/{id}/comment` · `/state` · `/pull-request` · `/result` | ações no card/PR |
| POST | `/repos/scan` | liga os clones encontrados; cria projetos para repositórios novos (idempotente pelo slug) |
| GET | `/repos` | repositórios visíveis ao token |
| POST | `/commands/claim` | `{ hosts: [...] }` (hosts do gh); próximo comando (204 se vazio) |
| POST | `/commands/{id}/result` | `{ ok, result, error }` |

## API do app (cookie de sessão)

`/ai/git-accounts` (CRUD, `/test`, `/remote-repos`, `/remote-repos/create`), `/ai/ado/connections/{id}/remote-repos[/create]`, `/ai/runner-commands/{id}` (polling), `/ai/repositories` (listar, ligar por URL, mudar projeto/padrão, remover) e `/ai/runs/preview?ticketId=|adoConnectionId=` (o que o Play vai usar).
| POST | `/runs/{id}/complete` | `SUCCEEDED` ou `FAILED` |
| GET/POST | `/runs`, `/workflows`, `/ado/connections/{id}/work-items` | usados pelo MCP para listar e dar play |
