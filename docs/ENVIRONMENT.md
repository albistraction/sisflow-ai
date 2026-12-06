# Variáveis de ambiente

Copie `.env.example` para `.env`. O Docker Compose lê esse arquivo automaticamente.

## Obrigatórias

| Variável | Uso |
|---|---|
| `POSTGRES_PASSWORD` | Senha do banco. Use um valor longo e exclusivo. |
| `JWT_SECRET` | Assina access/refresh tokens. Mínimo recomendado: 32 caracteres aleatórios. |
| `APP_ENCRYPTION_SECRET` | Cifra tokens GitHub/GitLab, segredos de webhook e credenciais legadas. Mínimo: 32 caracteres. Não troque sem planejar a rotação dos dados cifrados. |

## E-mail: RabbitMQ e Resend

| Variável | Padrão | Uso |
|---|---|---|
| `RESEND_API_KEY` | vazio | Chave usada **somente** pelo `notification-service`. Sem ela, confirmação/reset não serão entregues. |
| `RESEND_FROM_EMAIL` | `SisFlow <noreply@example.com>` | Remetente validado no Resend. |
| `SPRING_RABBITMQ_USERNAME` | `guest` | Usuário RabbitMQ interno. |
| `SPRING_RABBITMQ_PASSWORD` | `guest` | Senha RabbitMQ interna; altere em produção. |
| `NOTIFICATIONS_EXCHANGE` | `sisflow.notifications` | Exchange direto compartilhado. |
| `NOTIFICATIONS_EMAIL_QUEUE` | `notification.email.auth` | Fila consumida pelo notification-service. |
| `NOTIFICATIONS_EMAIL_ROUTING_KEY` | `email.auth` | Rota para confirmação/reset. |
| `NOTIFICATIONS_TICKET_QUEUE` | `notification.ticket.transfer` | Fila de eventos de ticket. |
| `NOTIFICATIONS_TICKET_ROUTING_KEY` | `ticket.transfer` | Rota de transferência de ticket. |

O SDK do Resend não existe no ticket-service nem no auth-service. Eles publicam mensagens; o notification-service consome e entrega.

## Aplicação e sessão

| Variável | Padrão local | Uso |
|---|---|---|
| `APP_PORT` | `3000` | Única porta publicada pelo Compose. |
| `APP_BASE_URL` | `http://localhost:3000` | URL pública usada nos links de e-mail. |
| `APP_BASE_DOMAIN` | `localhost` | Domínio base para resolução de workspace. |
| `APP_TRUST_HOST_HEADER` | `false` | Ative somente atrás de proxy confiável que reescreva `Host`/`X-Forwarded-Host`. |
| `AUTH_COOKIE_SECURE` | `false` | Em produção HTTPS, use `true`. |
| `AUTH_COOKIE_SAME_SITE` | `Lax` | Mantenha `Lax` com o proxy de mesma origem. |
| `JWT_EXPIRATION_MS` | `3600000` | Vida do access token em milissegundos. |
| `JWT_REFRESH_EXPIRATION_DAYS` | `30` | Vida da sessão renovável. |
| `EMAIL_CONFIRMATION_EXPIRATION_HOURS` | `24` | Validade do link de confirmação. |

## Banco, cache e arquivos

| Variável | Padrão | Uso |
|---|---|---|
| `POSTGRES_DB` | `sisflow` | Banco PostgreSQL. |
| `POSTGRES_USER` | `sisflow` | Usuário PostgreSQL. |
| `SPRING_CACHE_REDIS_TIME_TO_LIVE` | `10m` | TTL dos caches. |
| `SPRING_DATA_REDIS_TIMEOUT` | `2s` | Timeout do Redis. |
| `FILE_UPLOAD_BASE_DIR` | Compose usa `/app/uploads` | Diretório de anexos. |
| `FILE_DOWNLOAD_TOKEN_TTL_SECONDS` | `60` | Validade de link temporário. |
| `SLA_AUTOMATION_INTERVAL_MS` | `60000` | Intervalo da varredura distribuída de SLAs em risco. |

## Segurança e operação

`CORS_ALLOWED_ORIGINS` deve conter somente as origens públicas autorizadas. `SWAGGER_ENABLED` deve ser `false` quando a documentação pública não for necessária. As variáveis `SECURITY_LOGIN_*` controlam bloqueio de login e as `SECURITY_API_RATE_LIMIT_*` controlam cotas por papel/tenant/API key; os valores seguros de desenvolvimento já estão no `.env.example`.

No Kubernetes, os mesmos nomes ficam no `ConfigMap`, em `sisflow-core-secrets` e em `sisflow-notification-secrets`. `RESEND_API_KEY` e `RESEND_FROM_EMAIL` são montadas somente no pod do `notification-service`; auth e ticket não recebem essas credenciais.

Para gerar segredos, use um gerenciador de senhas ou:

```bash
openssl rand -base64 48
```
## Jenkins

| Variável | Padrão | Uso |
|---|---|---|
| `JENKINS_ALLOW_HTTP` | `false` | Permite controller Jenkins em HTTP. Use somente em rede interna confiável. |
| `JENKINS_ALLOW_PRIVATE_NETWORKS` | `true` | Permite endereços RFC1918 usados por Jenkins interno. |
| `JENKINS_ALLOWED_HOSTS` | vazio | Allowlist opcional, separada por vírgula. Recomendada em produção. |

Credenciais de cada controller são cadastradas pela interface e criptografadas com `APP_ENCRYPTION_SECRET`; não são variáveis globais do container.
