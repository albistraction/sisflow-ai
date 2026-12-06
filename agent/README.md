# sisflow-agent

Runner local da esteira de IA do SisFlow. Fica de olho na fila, executa os workflows com o **Claude Code** em um git worktree isolado por card e reporta tudo ao vivo no app. Também é um **servidor MCP** para usar o SisFlow de dentro do Claude Code.

Requisitos: Node 20+, git, [Claude Code](https://claude.com/claude-code) logado. `gh` (GitHub CLI) é necessário para GitHub Enterprise atrás de VPN e para PRs em contas sem token salvo.

```bash
npm install && npm link                       # instala o comando sisflow-agent
sisflow-agent login --url https://<seu-sisflow> --token sfa_...   # token: Esteira de IA → Configurar → Tokens
gh auth login --hostname github.suaempresa.com                    # só para GitHub Enterprise (uma vez)
sisflow-agent repos scan C:\Projects                              # acha os clones e cria/liga os projetos no SisFlow
sisflow-agent doctor
sisflow-agent monitor                          # Ctrl+C termina após os runs em andamento
```

## Comandos

| Comando | O que faz |
|---|---|
| `monitor [--once] [--concurrency N] [--poll S]` | busca runs e executa |
| `mcp` | servidor MCP stdio |
| `install-mcp` | `claude mcp add --scope user sisflow …` |
| `repos scan [pasta ...] [--depth N]` | encontra clones (remote GitHub, GitHub Enterprise ou Azure Repos), envia ao SisFlow e mapeia `slug → pasta`. Repositório sem projeto vira projeto do cliente do token |
| `repos add <slug\|url\|nome> <pasta>` · `repos list` | mapeamento manual |
| `config set <chave> <valor>` | `reposDir`, `clonesDir`, `autoClone`, `defaultRepo`, `allowShell`, `pollSeconds`, `concurrency`, `keepWorktrees`, `claudePath`, `worktreesDir` |

Enquanto o `monitor` roda ele também atende **pedidos do app** para os hosts em que o `gh` está logado: listar e criar repositórios de um GitHub Enterprise que só a sua máquina (na VPN) alcança.

Config em `~/.sisflow/agent.json` (`SISFLOW_URL`, `SISFLOW_TOKEN` e `SISFLOW_HOME` sobrescrevem).

## Como um run é executado

1. Acha o clone: `repos[slug]` → varredura de `scanRoots` → `git clone` em `~/.sisflow/repos/<host>/<owner>/<repo>`. Depois `git fetch` e `git worktree add -B <branch> ~/.sisflow/worktrees/<repo>/<card>` a partir de `origin/<base>`.
2. Cada passo do workflow é reportado (`STARTED/SUCCEEDED/FAILED/SKIPPED`). Passos `AGENT` rodam `claude -p --output-format stream-json` com o MCP `sisflow` (run atual) + os MCPs do workflow; o texto e as ferramentas usadas aparecem no app.
3. Commit/push (credenciais do git local), PR (servidor com o token salvo no SisFlow → MCP do GitHub → `gh pr create` → falha explicando o que configurar), comentário e mudança de estado no card.
4. Sucesso: worktree removido (a branch fica). Falha/cancelamento: worktree preservado para inspeção.

## Ferramentas MCP

`sisflow_get_task`, `sisflow_log`, `sisflow_comment`, `sisflow_set_state` (dentro de um run) e `sisflow_list_runs`, `sisflow_list_workflows`, `sisflow_list_ado_work_items`, `sisflow_play` (em qualquer sessão — ex.: “dá play no AB#1234 com o workflow padrão”). O comando `/sisflow-next` do repositório usa essas ferramentas.

## Testes

`npm test` — inclui um teste ponta a ponta com API falsa, repositório git temporário e um `claude` falso.
