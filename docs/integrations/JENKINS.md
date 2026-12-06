# Integração Jenkins

O SisFlow integra Jenkins ao mesmo Delivery Center usado por GitHub Actions, GitLab pipelines, ambientes, aprovações e deployments.

## O que funciona

- conexão com Jenkins por usuário + API token;
- teste da conexão e exibição da versão;
- descoberta de jobs, folders e multibranch pipelines;
- cadastro de um job como pipeline do projeto;
- disparo de builds normais ou parametrizados;
- acompanhamento da fila até o número definitivo do build;
- sincronização dos 30 builds mais recentes;
- status, autor, commit, duração e URL da execução;
- console log limitado a 512 KiB, sem persistência no SisFlow;
- callback HMAC opcional para atualização imediata;
- vínculo de execução com work items do mesmo projeto;
- continuidade até deployment, aprovação e rollback.

## Permissões mínimas no Jenkins

Crie uma conta técnica exclusiva para o SisFlow. Conceda apenas:

- `Overall/Read`;
- `Job/Read` nos folders/jobs necessários;
- `Job/Build` para jobs disparáveis pelo SisFlow;
- `Job/Discover` se a estratégia de autorização do Jenkins exigir.

Não use senha pessoal. Gere um API token em **usuário → Security → API Token**. Jenkins recomenda Basic Authentication com usuário e API token para clientes automatizados; requisições autenticadas dessa forma não precisam desabilitar CSRF nem enviar crumb.

## Conectar

1. Abra **Configurações → Git, Jenkins e CI/CD → Jenkins**.
2. Escolha o projeto.
3. Informe nome, URL base, usuário técnico e API token.
4. Clique **Salvar e testar**.
5. Copie o segredo de callback exibido uma única vez.
6. Clique **Descobrir jobs** e adicione os jobs desejados ao Delivery Center.

Por padrão, a URL precisa usar HTTPS. Para Jenkins exclusivamente interno em HTTP, defina `JENKINS_ALLOW_HTTP=true`. Use `JENKINS_ALLOWED_HOSTS=jenkins.example.com,jenkins.internal` em produção para criar uma allowlist contra SSRF.

## Executar builds

No **Delivery Center**, selecione o projeto e clique **Executar** no pipeline Jenkins. Parâmetros usam uma linha por valor:

```text
BRANCH=main
ENVIRONMENT=staging
VERSION=1.8.0
```

Ao selecionar work items, o SisFlow também envia `SISFLOW_WORK_ITEMS=SF-123,SF-456`. O job precisa declarar esse parâmetro se quiser consumi-lo; caso contrário, Jenkins pode ignorar ou rejeitar parâmetros desconhecidos conforme o tipo de job.

## Callback em tempo real

O callback é opcional. O botão **Sincronizar** consulta a Remote API sem plugin. Para atualização imediata, configure no job:

- URL: `https://SEU_SISFLOW/api/jenkins/webhooks/CONNECTION_ID`
- credencial Secret Text: o segredo mostrado ao criar a conexão;
- headers `X-SisFlow-Timestamp` e `X-SisFlow-Signature`;
- assinatura: `sha256=HMAC_SHA256(secret, timestamp + "." + payload)`.

Há um pipeline pronto em [`examples/jenkins/Jenkinsfile`](../../examples/jenkins/Jenkinsfile). Ele usa o plugin **HTTP Request** somente para enviar o callback; a integração principal não depende desse plugin.

Payload aceito:

```json
{
  "jobFullName": "folder/service-main",
  "jobDisplayName": "service-main",
  "buildNumber": 42,
  "status": "SUCCESS",
  "building": false,
  "branch": "main",
  "commitSha": "abc123",
  "commitMessage": "SF-123 corrige login",
  "actor": "jenkins",
  "url": "https://jenkins.example/job/folder/job/service-main/42/",
  "startedAt": "2026-08-14T12:00:00Z",
  "finishedAt": "2026-08-14T12:05:00Z",
  "durationSeconds": 300,
  "testTotal": 250,
  "testFailed": 0,
  "coveragePercent": 87.4,
  "workItemCodes": [123]
}
```

O timestamp tem tolerância de cinco minutos. O corpo é limitado a 1 MiB e códigos de work item só são vinculados quando pertencem ao tenant e ao projeto da conexão.

## Segurança e rede

- Tokens e segredos são criptografados com AES-GCM usando `APP_ENCRYPTION_SECRET`.
- Credenciais nunca são retornadas pela API.
- O cliente não segue redirects, limita resposta e timeout e bloqueia loopback, link-local e multicast.
- Redes privadas são permitidas por padrão porque Jenkins frequentemente é interno. Desative com `JENKINS_ALLOW_PRIVATE_NETWORKS=false` quando usar apenas controllers públicos.
- Não exponha Jenkins à internet apenas para o SisFlow. O SisFlow inicia as chamadas de saída; somente o callback SisFlow precisa ser acessível pelo Jenkins.
- Disparos aceitam `Idempotency-Key`; o frontend gera uma chave por ação. Callbacks têm assinatura HMAC, janela de cinco minutos, processamento idempotente e limite de 300 requisições por conexão/minuto.
- O console não é salvo no banco e a resposta é truncada em 512 KiB.

## Diagnóstico

| Sintoma | Verificação |
|---|---|
| HTTP 403 ao testar | Usuário/token incorretos ou falta de `Overall/Read`; Jenkins responde 403 sem negociação 401. |
| URL bloqueada | Revise HTTPS, DNS, `JENKINS_ALLOWED_HOSTS` e opções de rede privada. |
| Job não aparece | Conceda `Job/Discover` e `Job/Read` no folder pai. |
| Build fica na fila | Abra Jenkins para conferir executor, label, quiet mode ou bloqueio; depois sincronize. |
| Parâmetro rejeitado | Declare o parâmetro no Jenkinsfile/job ou remova-o da execução. |
| Callback 401 | Confira segredo, timestamp UTC, corpo idêntico ao assinado e prefixo `sha256=`. |
| Log indisponível | A execução ainda está na fila ou a conta não possui `Job/Read`. |

## Variáveis de ambiente

```dotenv
JENKINS_ALLOW_HTTP=false
JENKINS_ALLOW_PRIVATE_NETWORKS=true
JENKINS_ALLOWED_HOSTS=jenkins.example.com
```
