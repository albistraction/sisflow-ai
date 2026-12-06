<p align="center">
  <img src="assets/sisflow-logo.png" alt="SisFlow" width="300">
</p>

# SisFlow

Gestão de trabalho multi-tenant com **esteira de desenvolvimento por IA**: abra um card (SisFlow ou Azure DevOps), dê **play** e um agente Claude Code implementa, testa, faz commit/push, abre o PR e move o card — seguindo workflows configuráveis.

> Board Kanban, backlog, sprints, roadmap, work items, horas, suporte e integração GitHub/GitLab/Jenkins continuam incluídos.

## Esteira de IA em 1 minuto

```text
 Você (app)                      SisFlow (Railway)                    Sua máquina
 ───────────                     ─────────────────                    ───────────
 Card / ADO work item ──play──▶  run QUEUED  ◀──claim── sisflow-agent monitor
                                 workflow snapshot ───▶  git worktree da branch ai/<card>
 Acompanha ao vivo   ◀─events──  /agent/v1 (token sfa_) ◀── claude -p (+ MCP sisflow)
 Aprova (opcional)   ──approve─▶ WAITING_APPROVAL        ──▶ commit · push · PR (ADO/gh/az)
                                 ADO: comentário, estado, PR vinculado ao work item
```

1. **Configurar → Azure DevOps**: organização, projeto, PAT (Work Items + Code RW), repositório padrão e os estados `{active}/{review}/{done}`.
2. **Configurar → Workflows**: passos `AGENT`, `SHELL`, `GIT_COMMIT`, `GIT_PUSH`, `OPEN_PR`, `SET_STATE`, `COMMENT`, `APPROVAL`, modelo, permissões, ferramentas e **servidores MCP** extras. Três templates prontos.
3. **Configurar → Tokens**: gere o token do runner (só acessa `/agent/v1`).
4. Na sua máquina: `cd agent && npm install && npm link`, depois `sisflow-agent login --url https://<app> --token sfa_...`, `sisflow-agent repos add <repo> <clone>` e `sisflow-agent monitor`.
5. Abra um card → **Play**. Ou, de dentro do Claude Code: `sisflow-agent install-mcp` e `/sisflow-next`.

Detalhes: [docs/AI_PIPELINE.md](docs/AI_PIPELINE.md) · runner: [agent/README.md](agent/README.md).

## Deploy no Railway

```bash
bash scripts/railway-deploy.sh   # Git Bash no Windows; pede e-mail/senha do primeiro admin
```

Cria o projeto, Postgres, Redis, RabbitMQ e os serviços `ticket-service`, `auth-service`, `notification-service` e `web` (público), gera os segredos em `.railway-secrets.env` (**guarde esse arquivo**) e envia o código direto desta pasta. Para redeployar um serviço: `ONLY=web bash scripts/railway-deploy.sh`.

## Comece em 3 passos

Pré-requisito: Docker Desktop ou Docker Engine com Compose.

```bash
git clone <url-do-seu-repositorio> sisflow
cd sisflow
cp .env.example .env
docker compose up --build
```

Antes de subir, troque no `.env` `POSTGRES_PASSWORD`, `JWT_SECRET` e `APP_ENCRYPTION_SECRET`, e configure `RESEND_API_KEY`/`RESEND_FROM_EMAIL`. Depois abra [http://localhost:3000](http://localhost:3000), crie a organização e confirme o e-mail.

O Compose publica somente a aplicação web. PostgreSQL, Redis, RabbitMQ e as APIs ficam na rede interna do Docker.

## O que está incluído

- hierarquia `Initiative → Epic → Feature → Story → Task/Bug`, times e projetos compartilhados;
- board Kanban com drag-and-drop, filtros combináveis, consultas salvas, cards coloridos/ícones e WIP por time;
- backlog e planejamento de sprints por projeto/time, incluindo compromisso e rollover;
- roadmap por datas e saúde do item;
- busca global, views salvas, inbox e notificações no app;
- timesheet semanal simples, atalhos de horas e exportação CSV;
- relatórios de fluxo, throughput e distribuição do trabalho;
- central de suporte com conversa cliente/equipe, fila por severidade/SLA, pausa e escalada automática;
- Delivery Center com GitHub Actions/GitLab Pipeline, ambientes protegidos, aprovação, work items e rollback;
- GitHub e GitLab com webhook assinado e segredos criptografados;
- CI para GitHub/GitLab, imagens com SBOM/proveniência e Kubernetes com probes, HPA e PDB;
- organizações isoladas por tenant, RBAC, auditoria e rate limiting;
- autenticação por cookies HttpOnly, confirmação e reset por e-mail;
- entrega de e-mail assíncrona: `auth-service → RabbitMQ → notification-service → Resend`.

## Arquitetura do repositório

```text
frontend/                       React + TypeScript + Vite, servido pelo Nginx
agent/                          runner local (monitor + MCP) que executa os workflows com Claude Code
src/                            ticket-service (API de produto e Flyway)
services/auth-service/          contas, sessões e onboarding do workspace
services/notification-service/  consumidor RabbitMQ e único cliente Resend
docs/                           operação, arquitetura e segurança
docker-compose.yml              stack completa de desenvolvimento/produção simples
deploy/kubernetes/              base de produção e overlay standalone
```

O Nginx expõe uma origem única:

- `/` serve a SPA;
- `/api/auth/*` encaminha ao `auth-service`;
- `/api/*` encaminha ao `ticket-service` (inclui `/api/agent/v1/*`, a API do runner).

## Configuração

Veja [Variáveis de ambiente](docs/ENVIRONMENT.md) para a lista completa e quais valores são obrigatórios. Para produção:

- use HTTPS e defina `AUTH_COOKIE_SECURE=true`;
- use segredos aleatórios com pelo menos 32 caracteres;
- configure `APP_BASE_URL` com a URL pública exata;
- restrinja CORS à mesma URL pública;
- mantenha PostgreSQL, Redis e RabbitMQ sem portas públicas;
- faça backup do volume `postgres_data` e de `backend_uploads`.

## Integração GitHub/GitLab

Em **Configurações → GitHub & GitLab**, conecte o repositório e copie a URL de webhook exibida. Use o mesmo segredo no provedor e no SisFlow.

- GitHub: envie eventos de pull request com `X-Hub-Signature-256`.
- GitLab: prefira o signing token (`webhook-signature`); o `X-Gitlab-Token` legado continua aceito.
- Inclua `SF-123` no título, branch, commit ou descrição para vincular a mudança ao work item 123.

Tokens e segredos são cifrados com `APP_ENCRYPTION_SECRET` e nunca são devolvidos pela API.

## Desenvolvimento e validação

```bash
./mvnw test
cd services/auth-service && ./mvnw test
cd ../notification-service && ./mvnw test
cd ../../frontend && npm ci && npm test && npm run build
cd ../agent && npm install && npm test
```

Documentos úteis:

- [Arquitetura](docs/ARCHITECTURE.md)
- [Variáveis de ambiente](docs/ENVIRONMENT.md)
- [Guia de uso](docs/USER_GUIDE.md)
- [Kubernetes](deploy/kubernetes/README.md)
- [Central de documentação](docs/README.md)
- [Mapa do projeto para IA](docs/ai/README.md)
- [Auditoria de segurança mais recente](docs/security/SECURITY_AUDIT_2026-08-12.md)
- [Segurança](docs/security)
