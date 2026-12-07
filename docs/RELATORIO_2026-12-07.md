# Relatório — 7 de dezembro de 2026

Tudo abaixo está na `main`. O que ainda depende de você está em **O que falta fazer à mão**: sem esses passos, a pipeline do PR, as notificações da IA e as perguntas do Claude **não funcionam em produção**, porque o backend e o runner não são publicados sozinhos.

## O que falta fazer à mão

1. **Publicar o backend no Railway.** Só o serviço `web` (frontend) publica sozinho a partir da `main`. As mudanças de hoje no backend e a migration `V036` só entram com:
   ```bash
   ONLY=ticket-service bash scripts/railway-deploy.sh
   ```
   Não rodei isso: é um restart de produção com migration de banco, e você pediu só o envio para a `main`. Até lá o frontend novo já está no ar e apenas não mostra pipeline nem perguntas (as chamadas novas falham em silêncio; nada quebra).
2. **Atualizar o runner** (`agent/`, agora versão 0.4.0) na máquina onde roda o `sisflow-agent monitor`, e reiniciá-lo. O runner antigo não conhece o passo novo e o pula.
3. **CLI no runner para ler a pipeline:** `gh` logado (GitHub / GitHub Enterprise) ou `az` com a extensão `azure-devops` e `az login` (Azure Repos). Sem a CLI, o passo é pulado com o motivo no log, e o run não falha por isso.
4. **Railway:** `ticket-service`, `auth-service` e `notification-service` continuam sem ligação com o repositório (só `web` foi ligado).
5. **`scripts/railway-deploy.sh`:** o passo `deploy web frontend` provavelmente conflita com o `rootDirectory=frontend` que o `web` tem agora. Não mexi; use `ONLY=...` para os outros serviços.

## O que não foi testado

- **Azure Repos de verdade.** A leitura com `az` só foi testada com respostas simuladas. A do GitHub foi testada contra um PR público real.
- **Migration `V036` em produção.** Ela rodou no banco do CI (Postgres limpo). O trecho que acrescenta o passo novo aos workflows existentes não foi exercitado com dados reais; ele está escrito para ignorar um workflow malformado em vez de parar a migration.
- **Fluxo completo no navegador** (run real → pergunta → resposta → pipeline no card). Depende dos itens 1 e 2 acima. Cada parte tem teste automatizado, mas o conjunto não foi visto rodando.

## 1. Board, sidebar e modal

| Commit | O que mudou |
| --- | --- |
| `8681b52` | Board espelhando o Azure DevOps: colunas com limite, raias com as cores do board, cards com faixa colorida, campos, pai e tags estilizadas. |
| `c594c40` | Sidebar no estilo do Azure DevOps (hubs com ícone colorido, seletor de projeto, rodapé). |
| `d5c8a20` | O card abre em modal (`WorkItemDialog`) em vez de página inteira, nos dois boards. Há um link "Abrir em página inteira". |

## 2. Pipeline "Verify" verde

Commits `8a3d770` e `66ec53e`: `mvnw` sem permissão de execução, dois erros de lint, script de teste do runner, variável de ambiente do vitest e um teste do runner que removia o `git` do `PATH` no Linux.

Hoje apareceu mais uma falha, intermitente, e era um defeito real do runner: salvar um arquivo pelo app e commitar logo em seguida falhava com `index.lock`, porque o envio do diff em segundo plano ainda mexia no índice do git. Corrigido em `agent/src/remote.js`: o próximo comando espera esse envio terminar.

## 3. Pipeline do PR no card

- **Script no runner:** `agent/src/pr-checks.js`. Também funciona à mão: `sisflow-agent pr-checks <url-do-pr> [--json]`.
  - GitHub e GitHub Enterprise, via `gh`: cada workflow do Actions vira uma pipeline e seus jobs viram os stages. Checks de outros apps e commit statuses (é assim que o Jenkins reporta) também entram.
  - Azure Repos, via `az`: as políticas de build do PR são as pipelines e os stages do build são os stages.
- **Parte do fluxo de desenvolvimento:** novo tipo de passo `PR_CHECKS` ("Pipeline do PR"), no fim dos dois workflows padrão. A migration o acrescenta aos workflows que já abrem PR. O passo espera a pipeline terminar (30 min por padrão, configurável) e:
  - falha o run se a pipeline falhar, dizendo qual stage;
  - é pulado se o PR não tiver pipeline;
  - é pulado se o tempo acabar, e dá para atualizar depois pelo app.
- **Visual:** nós ligados por traços, verde / vermelho / azul girando / cinza, como a stage view do Jenkins.
  - No card dos dois boards: versão compacta, nome do stage ao passar o mouse. Só aparece se o PR tiver pipeline.
  - No run e na aba de IA do item: versão completa, com nome, duração, link para o log de cada stage e botão **Atualizar** (pede ao runner para ler de novo; a máquina precisa estar online).

## 4. Notificações no sino

O sino agora abre uma lista com as últimas notificações (antes só levava à página). Quem iniciou o run é avisado quando:

- o runner assume a tarefa;
- o run espera aprovação;
- o run termina, com o link do PR;
- o run falha, inclusive quando o runner para de responder;
- a pipeline do PR passa ou falha;
- o Claude faz uma pergunta.

Clicar abre o run. A página de notificações foi traduzida para português.

## 5. Perguntas do Claude respondidas pelo SisFlow

- O Claude no runner ganhou a ferramenta `sisflow_ask`: ele pergunta e fica esperando (30 min por padrão, até 60). Se ninguém responder, segue com a hipótese mais segura e registra a suposição.
- No run e na aba de IA do item aparece uma caixa amarela com a pergunta e o campo de resposta. A resposta vai direto para o Claude, que continua.
- Só quem iniciou o run, ou um moderador, pode responder. Há limite de 20 perguntas por run.

## Decisões que tomei sem perguntar

- **Um commit só para as partes 3, 4 e 5** (`f034f44`), em vez de um envio por parte: as três dividem a mesma migration e o mesmo serviço.
- **O passo `PR_CHECKS` falha o run** quando a pipeline falha. Se preferir só avisar, remova o passo do workflow em Esteira de IA → Configurar.
- **Notificação também quando o runner assume a tarefa.** Pode ser ruído se você roda muitos cards; é uma linha em `AgentRunService.claim`.
- **O status geral é recalculado no servidor** a partir dos stages, em vez de confiar no que o runner manda; nomes e links são limitados e só links `https` são guardados.

## Onde está cada coisa

| Parte | Arquivos |
| --- | --- |
| Banco | `src/main/resources/db/migration/V036__ai_pr_pipeline_questions_notifications.sql` |
| Backend | `ai/RunInsightsService.java`, `ai/RunInsightsController.java`, `ai/RunNotifier.java`, `ai/AgentRunQuestion.java`, rotas novas em `ai/AgentApiController.java` |
| Runner | `agent/src/pr-checks.js`, passo em `agent/src/executor.js`, comando em `agent/src/commands.js`, `sisflow_ask` em `agent/src/mcp.js` |
| Frontend | `components/ai/PrPipeline.tsx`, `components/NotificationBell.tsx`, `pages/app/Inbox.tsx` |
| Testes | `RunInsightsServiceTest.java` (7), `agent/test/pr-checks.test.js` (6), um caso novo em `agent/test/executor.test.js` |

Rotas novas: `GET /ai/pr-pipelines`, `GET /ai/runs/{id}/pr-pipeline`, `POST /ai/runs/{id}/pr-pipeline/refresh`, `GET /ai/runs/{id}/questions`, `POST /ai/runs/{id}/questions/{qid}/answer`; para o runner, `POST /agent/v1/runs/{id}/pr-checks`, `POST /agent/v1/runs/{id}/questions` e `GET /agent/v1/runs/{id}/questions/{qid}`.
