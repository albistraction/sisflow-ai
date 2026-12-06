# Arquitetura

## Fluxo de requisição

```text
Browser
  │ :3000
  ▼
Nginx + React SPA
  ├── /api/auth/* ──► auth-service :9091
  └── /api/*      ──► ticket-service :9090 ──► PostgreSQL / Redis
                              │
auth-service ─────────────────┴──► RabbitMQ
                                      │
                                      ▼
                            notification-service :9092
                                      │
                                      ▼
                                    Resend
```

## Multi-tenancy

Cada organização é um `tenant`. Dentro dela, pessoas participam de times; times coexistem em vários projetos com papéis diferentes; cada projeto pode ter workflow, sprints, suporte e delivery próprios. Clientes, usuários, workflow, grupos, projetos, sprints, labels, consultas, integrações, notificações e work items são consultados dentro do tenant autenticado. O tenant vem do token assinado e, quando `APP_TRUST_HOST_HEADER=true`, também precisa corresponder ao subdomínio resolvido.

O cadastro cria atomicamente a organização, o proprietário e os padrões mínimos: cliente de workspace, SLA, status Kanban, prioridades e tipos. Isso deixa a primeira sessão utilizável sem configuração manual.

## Autenticação

O browser recebe access e refresh tokens somente em cookies HttpOnly. O JavaScript não lê nem persiste credenciais. A SPA e as APIs compartilham a mesma origem por meio do Nginx, portanto não há necessidade de expor serviços ou usar tokens no `localStorage`.

## E-mail assíncrono

O auth-service e a fachada de compatibilidade do ticket-service publicam `CONFIRM_EMAIL` ou `RESET_PASSWORD` no exchange configurado. O notification-service é o único consumidor responsável por montar o link público e chamar o Resend. Assim, uma indisponibilidade do provedor não acopla o domínio de autenticação ao SDK externo.

## Integrações SCM

Cada integração pertence a um tenant e opcionalmente a um projeto. Access token e segredo são cifrados em repouso. Webhooks são públicos apenas no transporte, mas exigem HMAC SHA-256 (GitHub), signing token Standard Webhooks (GitLab atual) ou comparação constante do token GitLab legado. Assinaturas GitLab com mais de cinco minutos são rejeitadas. A busca pelo marcador `SF-<código>` ocorre sempre dentro do tenant da integração.

## Persistência

O ticket-service é o dono das migrações Flyway e deve ficar saudável antes do acesso inicial. Os três serviços compartilham o PostgreSQL atual por compatibilidade; os limites de código e mensageria permitem separar os bancos no futuro sem alterar o frontend.

## Planejamento e hierarquia

A hierarquia nativa é `Initiative → Epic → Feature → Story → Task/Bug`. Incidente, solicitação e mudança ficam no mesmo nível operacional de Story e podem ter Task/Bug como filhos. Pai e filho são validados no backend, assim como o contexto de projeto/time/sprint. Status globais atendem todo o workspace; status vinculados a um time criam workflows autônomos. Limites de WIP são contados por time, evitando que um time bloqueie o board de outro.

## Suporte e SLA

A central reúne Bug, Incident, Request e Change e ordena primeiro por severidade, depois pelo relógio de resolução. Respostas públicas atualizam primeira resposta/espera do cliente; notas internas nunca são expostas ao cliente. Status podem pausar o SLA. Ao atingir o percentual configurado, uma tarefa agendada usa advisory lock do PostgreSQL para escalar exatamente uma vez mesmo com várias réplicas e notificar responsável, leads, mantenedores e suporte do time.

## Delivery

Webhooks GitHub Actions e GitLab Pipeline alimentam execuções de pipeline. Jenkins usa Remote API com API token para descoberta, trigger, fila, sincronização e logs; um callback HMAC opcional atualiza resultados imediatamente. Ambientes têm tier, proteção e regra de aprovação; deployments ligam commit, versão e work items. Aprovar e fazer rollback exige owner/reviewer/maintainer e gera trilha própria. Imagens CI incluem SBOM/proveniência, tags imutáveis e caches isolados. O deploy usa concurrency lock, ambiente protegido e rollback automático do rollout.

## Kubernetes

`deploy/kubernetes/base` contém serviços stateless, probes, requests/limits, PDBs, HPA, Ingress e PVC RWX. `overlays/standalone` adiciona PostgreSQL, Redis e RabbitMQ para uma instalação completa em um cluster pequeno. Produção deve usar dependências gerenciadas, storage compartilhado e tags imutáveis. Consulte `deploy/kubernetes/README.md`.
