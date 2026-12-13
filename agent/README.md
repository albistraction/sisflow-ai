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
| `monitor [--once] [--concurrency N] [--poll S]` | busca runs e executa (runs ao mesmo tempo: o limite da máquina em Máquinas; `--concurrency` só põe um teto local) |
| `mcp` | servidor MCP stdio |
| `install-mcp` | `claude mcp add --scope user sisflow …` |
| `repos scan [pasta ...] [--depth N]` | encontra clones (remote GitHub, GitHub Enterprise ou Azure Repos), envia ao SisFlow e mapeia `slug → pasta`. Repositório sem projeto vira projeto do cliente do token |
| `repos add <slug\|url\|nome> <pasta>` · `repos list` | mapeamento manual |
| `rustdesk [id\|setup]` | mostra o ID do RustDesk desta máquina / aplica o servidor RustDesk privado do SisFlow |
| `kb profile <arquivos\|pastas\|globs...> [--json] [--out arq]` | perfil estrutural de um formato desconhecido (XML/JSON/YAML, em streaming): elementos, contagens, tipos de valor, exemplos e possíveis referências. Base da esteira que cria adaptadores de schema (`docs/kb/`) |
| `kb validate <arquivo>` | confere um schema canônico, uma receita de fonte ou um modelo de documentação contra a especificação (`kb/spec/`) |
| `kb init [--action] [--copy-template]` | prepara o repositório para a base de conhecimento: `.sisflow/kb.yml`, `docs/kb` e, com `--action`, a GitHub Action que espelha a KB no SisFlow |
| `kb check` / `kb index` | confere os documentos contra o modelo (seções, frontmatter, links) / gera `INDEX.md` |
| `kb sync` / `kb pull [--ack]` | envia a pasta da KB ao SisFlow / traz o que foi editado lá ou gerado do banco |
| `kb schema push <schema.json>` | envia um schema canônico; o SisFlow gera a documentação do banco (tabelas, ER por módulo) |
| `kb compare <schema.json> <ddl.sql>` | compara um schema canônico com o DDL real (critério de pronto de um adaptador) |
| `kb search <texto>` / `kb template` | busca na doc do projeto / mostra o modelo de documentação |
| `config set <chave> <valor>` | `screenSharing` (tela pelo app, padrão true), `browserPath`, `reposDir`, `clonesDir`, `autoClone`, `rustdeskId`, `rustdeskPath`, `defaultRepo`, `allowShell`, `pollSeconds`, `concurrency`, `keepWorktrees`, `claudePath`, `worktreesDir` |

Enquanto o `monitor` roda ele se anuncia ao app (**Máquinas**: online, RustDesk ID) e atende pedidos sobre os workspaces dos runs que executou: árvore de pastas, arquivo, diff, salvar e commit + push (detalhes em `docs/REMOTE_ACCESS.md`). Os worktrees ficam registrados em `~/.sisflow/workspaces.json`; a cada passo que mexe no código o diff é enviado ao app. Ele também atende **pedidos do app** para os hosts em que o `gh` está logado: listar e criar repositórios de um GitHub Enterprise que só a sua máquina (na VPN) alcança.

Config em `~/.sisflow/agent.json` (`SISFLOW_URL`, `SISFLOW_TOKEN` e `SISFLOW_HOME` sobrescrevem).

## Como um run é executado

1. Acha o clone: `repos[slug]` → varredura de `scanRoots` → `git clone` em `~/.sisflow/repos/<host>/<owner>/<repo>`. Depois `git fetch` e `git worktree add -B <branch> ~/.sisflow/worktrees/<repo>/<card>` a partir de `origin/<base>`.
2. Cada passo do workflow é reportado (`STARTED/SUCCEEDED/FAILED/SKIPPED`). Passos `AGENT` rodam `claude -p --output-format stream-json` com o MCP `sisflow` (run atual) + os MCPs do workflow; o texto e as ferramentas usadas aparecem no app.
3. Commit/push (credenciais do git local), PR (servidor com o token salvo no SisFlow → MCP do GitHub → `gh pr create` → falha explicando o que configurar), comentário e mudança de estado no card.
4. Sucesso: worktree removido (a branch fica). Falha/cancelamento: worktree preservado para inspeção.

## Ferramentas MCP

`sisflow_get_task`, `sisflow_log`, `sisflow_comment`, `sisflow_set_state` (dentro de um run) e `sisflow_list_runs`, `sisflow_list_runners`, `sisflow_list_workflows`, `sisflow_list_ado_work_items`, `sisflow_play` (em qualquer sessão — ex.: “dá play no AB#1234 com o workflow padrão”; com `project` em vez de card, roda sobre o projeto inteiro, sem card: “roda a esteira de documentação no projeto Dispeak”). O comando `/sisflow-next` do repositório usa essas ferramentas.

Workflows: `sisflow_get_workflow` lê um workflow por inteiro; `sisflow_create_workflow` e `sisflow_update_workflow` criam e alteram (perfil de moderador ou acima — ex.: “cria um workflow que planeja, espera aprovação e abre PR”). As duas últimas não existem dentro de um run: o agente da esteira não reescreve a própria esteira.

Cards: `sisflow_create_ticket` cria um work item num projeto (por id, nome ou chave), com as regras do app; um token restrito a um cliente só cria nos projetos dele.

Base de conhecimento (projeto descoberto pelo remote do repositório da pasta de trabalho, ou `projectId` em `.sisflow/kb.yml`): `sisflow_kb_template`, `sisflow_kb_profile`, `sisflow_kb_search`, `sisflow_kb_read`, `sisflow_kb_write`, `sisflow_kb_upload_schema`, `sisflow_kb_pull`, `sisflow_kb_check`, `sisflow_kb_index` e, fora de um run, `sisflow_kb_sync`. Dentro de um run, os arquivos lidos ficam restritos à pasta de trabalho.

Acesso a pastas: além das pastas especiais do sistema, `REPO` com subpasta `<repositório>` (ex.: `acme/gerador-estrutura`) libera um repositório mapeado neste runner, para o agente ler o contexto de outro projeto.

## Testes

`npm test` — inclui um teste ponta a ponta com API falsa, repositório git temporário e um `claude` falso.

## Qual máquina roda cada run

- Cada máquina tem um limite de runs ao mesmo tempo (Máquinas → "Runs ao mesmo tempo", padrão 1); cada run usa a própria worktree. O SisFlow garante o limite; a mudança chega ao runner em até um minuto.
- Cada pessoa ordena as próprias máquinas (e as compartilhadas com a empresa que quiser usar) em Máquinas → "Sua ordem de preferência". A primeira é a padrão no play.
- Padrão por projeto (Máquinas → "Padrão por projeto"): ex. projetos da empresa na máquina da empresa; vale antes da ordem quando o play não escolhe máquina.
- No play (app ou `sisflow_play` com `runner`), escolha a máquina, "qualquer uma das minhas" ou deixe a padrão. Se ela estiver cheia ou desligada, a próxima livre da sua ordem com acesso ao projeto pega o run (desligue "outra das minhas pode pegar" para esperar só por ela).
- Uma máquina com token compartilhado com a empresa só pega runs mandados para ela, de quem a colocou na própria ordem, ou de quem não tem máquina nenhuma.
- Documentar sem PR: a esteira "KB · Documentar projeto do zero (só no SisFlow)" escreve na pasta da KB da worktree e publica com `sisflow_kb_publish` direto na base do SisFlow (sem commit, push nem PR).
- Nova tentativa e "pedir ajuste" vão primeiro para a máquina que rodou o run anterior (a worktree está lá).
