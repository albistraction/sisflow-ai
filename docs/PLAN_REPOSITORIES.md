# Plano: cards, repositórios e runners desacoplados

Status: implementado e em produção em 2026-12-06 (V030). Diferenças: a tela de repositórios fica em Esteira de IA → Configurar → Repositórios (não dentro do cadastro de projeto).

## Cenário que precisa funcionar

- Cards no **Azure DevOps** e código no **GitHub Enterprise**, atrás de VPN. O servidor no Railway não alcança esse host.
- Side projects com cards no SisFlow e código no **github.com**.
- Configurar com o mínimo de passos: `login` e `scan` no runner, e o resto aparece no app.

## Modelo

| Conceito | O que é |
|---|---|
| **Cliente** (cadastro existente) | agrupa projetos, por exemplo "Empresa X" e "Pessoal" |
| **Token de IA** | por **usuário + cliente**; o runner só pega runs dos projetos desse cliente |
| **Conta Git** | host + credencial do usuário: github.com (token criptografado no banco), GHE (gh local do runner) ou Azure Repos (PAT da conexão ADO) |
| **Repositório** | `scm_integrations` ligado a um projeto e a uma conta Git; slug `host/owner/repo` |
| **Conexão ADO** | fonte de cards; aponta para 1 projeto do SisFlow |

Resolução de um run: card → projeto → repositório (e sua conta Git) → runner do cliente.

### Quem executa operações Git

| Conta | Listar repos | Criar repo | Abrir PR | Push |
|---|---|---|---|---|
| github.com | servidor (token do banco) | servidor | servidor | git local |
| GitHub Enterprise (VPN) | runner (`gh`) | runner (`gh`) | runner (`gh pr create`) | git local |
| Azure Repos | servidor (PAT) | servidor | servidor | git local |

Pedidos que só o runner alcança, como listar ou criar repos no GHE, viram **comandos de runner**. Eles entram numa fila e o runner do cliente os pega no mesmo polling dos runs. A tela espera a resposta por alguns segundos.

## Decisões

1. Abrir PR: o servidor ou o runner, conforme a conta. O MCP do GitHub é opcional por workflow; ligado, o token vai para o runner só durante o run (só para contas com token no banco).
2. Push: credenciais do git local.
3. Conexão ADO → 1 projeto do SisFlow.
4. Clone local não encontrado: o runner clona em `~/.sisflow/repos/<host>/<owner>/<repo>`.
5. Autenticação no GHE: `gh auth login --hostname <host>` na máquina. Nenhum token do GHE vai para o banco.
6. `repos scan`: um repositório não ligado a nenhum projeto vira projeto automaticamente no cliente do token.
7. O escopo do token usa o cadastro de Cliente existente.

## Fluxo de configuração (alvo)

```
App: Configurações → Esteira de IA → Gerar token → escolher cliente "Empresa X"
Máquina:
  gh auth login --hostname github.empresa.com      # só para GHE, uma vez
  sisflow-agent login --url https://... --token sfa_...
  sisflow-agent repos scan C:\code                  # cria/liga projetos e repositórios
  sisflow-agent monitor
App (ADO): Conectar Azure DevOps → escolher o projeto criado pelo scan
```

## Etapas

1. **Migration V030**
   - `agent_tokens.customer_id`.
   - `git_accounts`: `user_id`, `tenant_id`, `provider` (`GITHUB | GITHUB_ENTERPRISE | AZURE_REPOS`), `host`, `api_url`, `token_encrypted` (nulo para GHE), `executor` (`SERVER | RUNNER`), `ado_connection_id`.
   - `scm_integrations`: `git_account_id`, `slug`, `clone_url`, `default_branch`, `is_default`.
   - `ado_connections.project_id`.
   - `agent_runs`: `repository_id`, `customer_id`.
   - `runner_commands`: `id`, `tenant_id`, `customer_id`, `type`, `payload`, `status`, `result`, `claimed_by`, `timestamps`.
   - `agent_workflows.github_mcp`.
   - Backfill a partir de `projects.github_owner/github_repository` e `ado_connections.default_repository`.
2. **Servidor**
   - Tokens com cliente; o claim filtra runs por `customer_id` (o token antigo, sem cliente, continua pegando tudo).
   - `GitAccountService`, `GitHubClient` (github.com/API v3, com allowlist), `RepositoryService` (listar, criar, ligar).
   - `RunnerCommandService` (fila e espera com timeout).
   - `POST /agent/v1/repos/scan`: recebe os remotes e cria cliente → sistema padrão → projeto → repositório quando faltar (idempotente pelo slug).
   - `openPullRequest` despacha por executor; para executor RUNNER, o passo `OPEN_PR` roda `gh pr create` local e reporta a URL.
3. **Runner**
   - Comando `repos scan <dir>`.
   - Resolve o clone pelo remote, ou clona.
   - Polling de comandos: `list-repos` e `create-repo` via `gh`, e `open-pr` via `gh` para contas RUNNER.
   - Mapeia host → `gh --hostname`.
   - `doctor` mostra os hosts logados no gh.
4. **Frontend**
   - Gerar token com seletor de cliente.
   - Contas Git (github.com: token, testar; GHE: host, sem token).
   - Projeto → Repositórios: escolher da conta (lista), criar novo, ou ligar manualmente.
   - Conexão ADO → projeto.
   - O Play mostra o repositório resolvido.
   - Workflow com o toggle "MCP do GitHub".
5. **Compatibilidade**: runs, workflows e tokens existentes seguem funcionando; se o repositório não for resolvido, cai no comportamento atual.
6. **Testes e docs**: unitários (resolução, scan idempotente, filtro por cliente, `GitHubClient`), runner com `gh` e `git` falsos, `docs/AI_PIPELINE.md`, `agent/README.md`, deploy.
