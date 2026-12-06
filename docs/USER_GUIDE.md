# Guia rápido de uso

Este conteúdo também está disponível dentro do produto em **Ajuda → Documentação** (`/app/docs`), com busca por assunto. Use este arquivo para operação, onboarding e treinamento fora da aplicação.

## 1. Crie o workspace

Na tela de cadastro, informe seu nome, organização, e-mail e senha. O SisFlow cria o workspace e envia a confirmação pelo pipeline RabbitMQ/Resend. Ao abrir o link, a sessão é criada por cookie e o board já contém um workflow inicial.

## 2. Organize o trabalho

- **Backlog:** priorize os próximos work items e atribua story points.
- **Times e projetos:** um time pode atuar em vários projetos como owner, contributor, support ou reviewer; cada projeto escolhe seu time principal, cor, ícone e chave.
- **Sprints:** crie um período e objetivo por projeto/time. Times diferentes podem manter sprints ativas em paralelo.
- **Board:** filtre por projeto, time, sprint, tipo, prioridade, label e texto. Cartões aceitam cor/ícone próprios e um limite de WIP por time impede sobrecarga.
- **Consultas:** combine filtros no board e use **Salvar consulta**. Consultas compartilhadas aparecem para o workspace.
- **Roadmap:** use data inicial, vencimento e saúde para visualizar entregas.
- **Relações:** conecte itens como bloqueio, duplicata ou relação simples.

Use `SF-123` como identificador legível em conversas, branches e pull/merge requests.

## 3. Registre horas

Abra **Timesheet**, escolha o dia e o work item, selecione um atalho (`0.5h`, `1h`, `2h`, `4h`, `8h`) ou digite o valor e adicione uma nota opcional. A grade mostra totais diários e semanais. **CSV** baixa a semana visível.

Cada usuário altera ou exclui apenas seus próprios apontamentos. Consultas de outra pessoa são destinadas aos papéis de gestão e continuam limitadas ao workspace.

## 4. Conecte código

Em **Configurações → GitHub & GitLab**:

1. escolha o provedor e repositório;
2. gere um segredo forte; no GitLab atual, prefira **Generate signing token**, copie o valor `whsec_...` e salve-o no SisFlow;
3. copie a URL de webhook mostrada no cartão;
4. cadastre a URL e o mesmo segredo no provedor;
5. use `SF-123` no título ou branch da mudança.

Para GitLab self-hosted, informe a URL base. O access token é opcional para o recebimento de webhook, mas pode ser usado por futuras operações ativas.

## 5. Ajuste o workflow

Administradores e moderadores configuram status, categorias de fluxo, cores e limite de WIP; também gerenciam labels, prioridades, tipos, grupos e integrações. O proprietário recebe o papel `tenant_admin` no onboarding.

## 6. Atenda clientes sem perder contexto

Abra **Central de suporte**. A fila já chega ordenada por severidade e SLA: assuma o item, escale quando necessário e abra a conversa. **Responder cliente** gera uma mensagem pública e registra a primeira resposta; **Nota interna** fica somente para a equipe. Use status com `pauseSla` durante espera por cliente/terceiro. Leads, maintainers e support recebem alerta automático quando o SLA entra na faixa de risco.

## 7. Entregue software

Em **Delivery**, escolha o projeto para acompanhar ambientes, última execução de cada pipeline e deployments. Ambientes protegidos sempre exigem aprovação. Somente owner, reviewer, lead ou maintainer aprova/recusa e solicita rollback. Commits e PRs/MRs com `SF-123` mantêm o deploy ligado ao trabalho que o originou.

Para Jenkins, abra **Configurações → Git, Jenkins e CI/CD**, conecte uma conta técnica por API token, descubra os jobs e adicione os desejados ao Delivery Center. Ali você pode executar com parâmetros, selecionar os work items da entrega, acompanhar a fila, sincronizar resultados e abrir logs. O callback HMAC é opcional e está documentado em [`docs/integrations/JENKINS.md`](integrations/JENKINS.md).

## Permissões e isolamento

- **Cliente:** cria e acompanha apenas itens permitidos, normalmente criados por ele ou atribuídos a ele.
- **Desenvolvedor:** executa trabalho, consulta operação e registra entregas.
- **Moderador:** administra fluxo, times, sprints, labels, SLA e suporte.
- **Administrador:** gerencia organização, usuários, integrações, projetos e permissões.

Todo dado funcional pertence a um workspace. Alterar um UUID na URL não concede acesso: recursos são carregados pelo tenant do token e depois passam pela autorização do objeto. Conceda sempre o menor papel necessário.

## Ajuda dentro do produto

O ícone `?` no topo abre a central de documentação. Ela explica hierarquia, boards, sprint, suporte, delivery, timesheet, atalhos, segurança, API e diagnóstico. A busca global continua em `Ctrl/Cmd + K`; a documentação possui sua própria busca por tópicos.

## Sintaxe de consultas

O endpoint e o board aceitam termos separados por espaço: `project=<uuid>`, `team=<uuid>`, `sprint=<uuid>`, `status=<uuid>`, `assignee=me`, `kind=BUG`, `priority=high`, `label=<uuid>` e `text=erro~login`. Um texto sem operador vira busca livre. A API pagina resultados e limita cada página a 200 itens para manter o board responsivo.

## Diagnóstico de e-mail

Se a confirmação não chegar:

1. confira se `RESEND_API_KEY` está preenchida e `RESEND_FROM_EMAIL` está validado;
2. veja a saúde do RabbitMQ e do `notification-service`;
3. confira os logs do consumidor: `docker compose logs notification-service`;
4. confirme que `APP_BASE_URL` é acessível pelo usuário.

Não adicione a chave Resend ao auth-service ou ticket-service; isso quebraria o limite arquitetural do projeto.

## Cadastro retorna erro após atualização

Reconstrua o `auth-service` para garantir que a imagem contém a versão atual:

```bash
docker compose up -d --build --force-recreate auth-service
docker compose ps auth-service
docker compose logs --since=2m -f auth-service
```

Executar somente `docker compose build` cria a imagem, mas não substitui o container que já está rodando. Evite consultar um ID antigo com `docker logs <id>`; use `docker compose logs`, que acompanha o container atual do serviço.

Uma tentativa de cadastro que falha é transacional: tenant, usuário e configurações parciais são revertidos juntos. Depois de reconstruir, o mesmo e-mail pode ser cadastrado novamente; não é necessário apagar o volume do PostgreSQL.
