#!/usr/bin/env bash
# Deploys the whole SisFlow stack to Railway from this folder (no GitHub needed).
#
#   bash scripts/railway-deploy.sh            # first run creates everything; later runs redeploy code
#   ONLY=web bash scripts/railway-deploy.sh   # redeploy a single service (ticket-service|auth-service|notification-service|web)
#
# Optional environment (asked interactively when missing on the first run):
#   RAILWAY_PROJECT_NAME      default: sisflow-ai
#   BOOTSTRAP_ADMIN_EMAIL     first admin account (created on first boot)
#   BOOTSTRAP_ADMIN_PASSWORD
#   RESEND_API_KEY / RESEND_FROM_EMAIL   e-mail delivery (confirmation/reset). Optional.
#   CUSTOM_DOMAIN             e.g. sisflow.example.com (otherwise a *.up.railway.app domain is generated)
#
# Secrets generated here are saved in .railway-secrets.env (git-ignored). KEEP THAT FILE:
# APP_ENCRYPTION_SECRET encrypts the ADO PATs and Git tokens stored in the database.
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd)"
SECRETS_FILE="$ROOT/.railway-secrets.env"
PROJECT_NAME="${RAILWAY_PROJECT_NAME:-sisflow-ai}"
ONLY="${ONLY:-}"

bold() { printf '\n\033[1m%s\033[0m\n' "$*"; }
info() { printf '  %s\n' "$*"; }
die() { printf '\n\033[31m✖ %s\033[0m\n' "$*" >&2; exit 1; }
rand() { openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c "${1:-48}"; }

command -v railway >/dev/null || die "Railway CLI não encontrada. Instale: npm i -g @railway/cli  (ou https://docs.railway.com/guides/cli)"
command -v openssl >/dev/null || die "openssl não encontrado (use o Git Bash no Windows)."

# ── 1. Login + project ─────────────────────────────────────────────────────
bold "1/6 Railway"
if ! railway whoami >/dev/null 2>&1; then
  info "Faça login no navegador…"
  railway login
fi
info "Conta: $(railway whoami 2>/dev/null | tail -1)"

if ! railway status >/dev/null 2>&1; then
  info "Criando projeto $PROJECT_NAME…"
  railway init --name "$PROJECT_NAME"
fi
info "$(railway status 2>/dev/null | head -3 | tr '\n' ' ')"

service_exists() { railway variable list --service "$1" --kv >/dev/null 2>&1; }

# ── 2. Secrets (generated once, reused forever) ────────────────────────────
bold "2/6 Segredos"
touch "$SECRETS_FILE"; chmod 600 "$SECRETS_FILE" 2>/dev/null || true
# shellcheck disable=SC1090
source "$SECRETS_FILE"
save() { grep -v "^$1=" "$SECRETS_FILE" > "$SECRETS_FILE.tmp" || true; printf '%s=%q\n' "$1" "$2" >> "$SECRETS_FILE.tmp"; mv "$SECRETS_FILE.tmp" "$SECRETS_FILE"; }
: "${JWT_SECRET:=$(rand 64)}";             save JWT_SECRET "$JWT_SECRET"
: "${APP_ENCRYPTION_SECRET:=$(rand 64)}";  save APP_ENCRYPTION_SECRET "$APP_ENCRYPTION_SECRET"
: "${RABBITMQ_PASSWORD:=$(rand 32)}";      save RABBITMQ_PASSWORD "$RABBITMQ_PASSWORD"
if [ -z "${BOOTSTRAP_ADMIN_EMAIL:-}" ] && [ -z "$ONLY" ]; then read -rp "  E-mail do primeiro admin: " BOOTSTRAP_ADMIN_EMAIL; fi
if [ -z "${BOOTSTRAP_ADMIN_PASSWORD:-}" ] && [ -z "$ONLY" ]; then read -rsp "  Senha do primeiro admin (mín. 12): " BOOTSTRAP_ADMIN_PASSWORD; echo; fi
[ -n "${BOOTSTRAP_ADMIN_EMAIL:-}" ] && save BOOTSTRAP_ADMIN_EMAIL "$BOOTSTRAP_ADMIN_EMAIL"
[ -n "${BOOTSTRAP_ADMIN_PASSWORD:-}" ] && save BOOTSTRAP_ADMIN_PASSWORD "$BOOTSTRAP_ADMIN_PASSWORD"
[ -n "${RESEND_API_KEY:-}" ] && save RESEND_API_KEY "$RESEND_API_KEY"
[ -n "${RESEND_FROM_EMAIL:-}" ] && save RESEND_FROM_EMAIL "$RESEND_FROM_EMAIL"
info "Salvos em .railway-secrets.env (não commite, faça backup)."

# ── 3. Infra: Postgres, Redis, RabbitMQ ────────────────────────────────────
bold "3/6 Infraestrutura"
if [ -z "$ONLY" ]; then
  service_exists Postgres || { info "Adicionando Postgres…"; railway add --database postgres; }
  service_exists Redis    || { info "Adicionando Redis…";    railway add --database redis; }
  if ! service_exists rabbitmq; then
    info "Adicionando RabbitMQ…"
    railway add --service rabbitmq --image rabbitmq:3.13-management-alpine \
      --variables "RABBITMQ_DEFAULT_USER=sisflow" --variables "RABBITMQ_DEFAULT_PASS=$RABBITMQ_PASSWORD"
  fi
fi

# ── 4. App services + variables ────────────────────────────────────────────
bold "4/6 Serviços e variáveis"
# Passing --variables at creation keeps `railway add` non-interactive (without it the CLI prompts for variables).
for pair in ticket-service:9090 auth-service:9091 notification-service:9092 web:8080; do
  svc="${pair%%:*}"; port="${pair##*:}"
  service_exists "$svc" || { info "Criando serviço $svc…"; railway add --service "$svc" --variables "PORT=$port" < /dev/null; }
done

PUBLIC='https://${{web.RAILWAY_PUBLIC_DOMAIN}}'
[ -n "${CUSTOM_DOMAIN:-}" ] && PUBLIC="https://$CUSTOM_DOMAIN"
DB_URL='jdbc:postgresql://${{Postgres.PGHOST}}:${{Postgres.PGPORT}}/${{Postgres.PGDATABASE}}?sslmode=disable'
COMMON=(
  "JWT_SECRET=$JWT_SECRET"
  "CORS_ALLOWED_ORIGINS=$PUBLIC"
  'SPRING_RABBITMQ_HOST=${{rabbitmq.RAILWAY_PRIVATE_DOMAIN}}'
  "SPRING_RABBITMQ_PORT=5672"
  "SPRING_RABBITMQ_USERNAME=sisflow"
  "SPRING_RABBITMQ_PASSWORD=$RABBITMQ_PASSWORD"
)
DB=(
  "SPRING_DATASOURCE_URL=$DB_URL"
  'SPRING_DATASOURCE_USERNAME=${{Postgres.PGUSER}}'
  'SPRING_DATASOURCE_PASSWORD=${{Postgres.PGPASSWORD}}'
  'SPRING_DATA_REDIS_HOST=${{Redis.REDISHOST}}'
  'SPRING_DATA_REDIS_PORT=${{Redis.REDISPORT}}'
  'SPRING_DATA_REDIS_PASSWORD=${{Redis.REDISPASSWORD}}'
)

setvars() { local svc=$1; shift; railway variable set --service "$svc" --skip-deploys "$@" >/dev/null; info "✔ variáveis de $svc"; }

if [ -z "$ONLY" ]; then
  setvars ticket-service "${COMMON[@]}" "${DB[@]}" \
    "PORT=9090" "APP_ENCRYPTION_SECRET=$APP_ENCRYPTION_SECRET" "APP_BASE_URL=$PUBLIC" \
    "SWAGGER_ENABLED=false" "FILE_UPLOAD_BASE_DIR=/app/uploads" \
    "BOOTSTRAP_ADMIN_EMAIL=${BOOTSTRAP_ADMIN_EMAIL:-}" "BOOTSTRAP_ADMIN_PASSWORD=${BOOTSTRAP_ADMIN_PASSWORD:-}" \
    "AI_RUNNER_STALE_MINUTES=10" "NOTIFICATIONS_EMAIL_ROUTING_KEY=email.auth"
  setvars auth-service "${COMMON[@]}" "${DB[@]}" \
    "PORT=9091" "AUTH_COOKIE_SECURE=true" "AUTH_COOKIE_SAME_SITE=Lax" "APP_TRUST_PROXY_HEADERS=true"
  setvars notification-service "${COMMON[@]}" \
    "PORT=9092" "APP_BASE_URL=$PUBLIC" \
    "RESEND_API_KEY=${RESEND_API_KEY:-not-configured}" "RESEND_FROM_EMAIL=${RESEND_FROM_EMAIL:-SisFlow <noreply@example.com>}"
  setvars web "PORT=8080" "NGINX_RESOLVER=[fd12::10]" \
    'TICKET_SERVICE_URL=http://${{ticket-service.RAILWAY_PRIVATE_DOMAIN}}:9090' \
    'AUTH_SERVICE_URL=http://${{auth-service.RAILWAY_PRIVATE_DOMAIN}}:9091'
fi

# ── 5. Deploy code ─────────────────────────────────────────────────────────
bold "5/6 Deploy"
deploy() {
  local svc=$1 path=$2
  if [ -n "$ONLY" ] && [ "$ONLY" != "$svc" ]; then return; fi
  info "Enviando $svc ($path)…"
  # The Java services run as native executables. Railway reads ./Dockerfile here (it ignored dockerfilePath of
  # railway.json), so a temporary copy is sent with Dockerfile.native in its place. JVM=1 sends the JVM image.
  if [ -z "${JVM:-}" ] && [ -f "$path/Dockerfile.native" ]; then
    local tmp; tmp=$(mktemp -d)
    cp -r "$path/pom.xml" "$path/src" "$tmp/"; cp "$path/Dockerfile.native" "$tmp/Dockerfile"
    railway up "$tmp" --path-as-root --service "$svc" --detach -m "deploy $svc (native)"
    rm -rf "$tmp"; return
  fi
  if [ "$path" = "." ]; then railway up --service "$svc" --detach -m "deploy $svc"
  else railway up "$path" --path-as-root --service "$svc" --detach -m "deploy $svc"; fi
}
deploy ticket-service .
deploy auth-service services/auth-service
deploy notification-service services/notification-service
deploy web frontend

# ── 6. Public domain ───────────────────────────────────────────────────────
bold "6/6 Domínio"
if [ -z "$ONLY" ]; then
  if [ -n "${CUSTOM_DOMAIN:-}" ]; then
    railway domain "$CUSTOM_DOMAIN" --service web --port 8080 || true
    URL="https://$CUSTOM_DOMAIN"
  else
    DOMAIN_OUT="$(railway domain --service web --port 8080 2>&1 || true)"
    URL="$(printf '%s' "$DOMAIN_OUT" | grep -oE 'https?://[A-Za-z0-9.-]+\.up\.railway\.app' | head -1)"
    [ -z "$URL" ] && URL="$(railway domain list --service web 2>/dev/null | grep -oE '[A-Za-z0-9.-]+\.up\.railway\.app' | head -1 | sed 's#^#https://#')"
  fi
fi

cat <<EOF

✔ Deploy disparado. O primeiro build Java leva ~5-8 min.
  Acompanhe:   railway logs --service ticket-service
  Status:      railway service status
  App:         ${URL:-veja 'railway domain list --service web'}

Depois que subir:
  1. Entre com ${BOOTSTRAP_ADMIN_EMAIL:-o admin configurado} em ${URL:-<url>}/auth/login
  2. Esteira de IA → Configurar → Azure DevOps (PAT) e Tokens (gere o token do runner)
  3. Na sua máquina:  cd agent && npm install && npm link
                      sisflow-agent login --url ${URL:-<url>} --token sfa_...
                      sisflow-agent monitor

Uploads de anexos: adicione um Volume no serviço ticket-service montado em /app/uploads
(Railway → ticket-service → Settings → Volumes) e defina RAILWAY_RUN_UID=0 nesse serviço.
EOF
