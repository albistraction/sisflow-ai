#!/usr/bin/env bash
# Starts the whole stack with throwaway data. Usage: stack.sh jvm|native   (images sisflow-<service>:<variant>)
set -euo pipefail
V=$1; W=$(mktemp -d); cd "$(dirname "$0")"
docker network create sf >/dev/null
docker run -d --name pg --network sf -p 5432:5432 -e POSTGRES_DB=sisflow -e POSTGRES_USER=sisflow -e POSTGRES_PASSWORD=sisflow postgres:18-alpine >/dev/null
docker run -d --name redis --network sf redis:8.2 >/dev/null
docker run -d --name rabbit --network sf -p 15672:15672 -e RABBITMQ_DEFAULT_USER=sisflow -e RABBITMQ_DEFAULT_PASS=sisflow rabbitmq:3.13-management-alpine >/dev/null
# Local stand-in for api.resend.com, so no e-mail leaves the machine.
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -keyout $W/key.pem -out $W/cert.pem -subj /CN=api.resend.com -addext subjectAltName=DNS:api.resend.com 2>/dev/null
keytool -importcert -noprompt -alias r -file $W/cert.pem -keystore $W/trust.p12 -storetype PKCS12 -storepass changeit 2>/dev/null
chmod 755 $W; chmod 644 $W/*
docker run -d --name resend --network sf --network-alias api.resend.com -v $W:/w -v "$PWD/resend-mock.mjs:/m.mjs" node:22-alpine node /m.mjs >/dev/null
for i in $(seq 60); do docker exec pg pg_isready -U sisflow -q && docker exec rabbit rabbitmq-diagnostics -q check_port_connectivity >/dev/null 2>&1 && break; sleep 1; done
C=(--network sf -e JWT_SECRET=test-only-secret-at-least-32-characters-long -e CORS_ALLOWED_ORIGINS=http://localhost:8080
   -e SPRING_RABBITMQ_HOST=rabbit -e SPRING_RABBITMQ_USERNAME=sisflow -e SPRING_RABBITMQ_PASSWORD=sisflow)
D=(-e SPRING_DATASOURCE_URL=jdbc:postgresql://pg:5432/sisflow -e SPRING_DATASOURCE_USERNAME=sisflow -e SPRING_DATASOURCE_PASSWORD=sisflow -e SPRING_DATA_REDIS_HOST=redis)
T="-Djavax.net.ssl.trustStore=/w/trust.p12 -Djavax.net.ssl.trustStorePassword=changeit"
wait_up() { for i in $(seq 90); do curl -fsS "localhost:$2/health" >/dev/null 2>&1 && return; sleep 1; done; echo "$1 did not start"; docker logs "$1" 2>&1 | tail -80; return 1; }
ticket() { docker run -d --name ticket "${C[@]}" "${D[@]}" -p 9090:9090 -e APP_ENCRYPTION_SECRET=test-only-encryption-secret-32-bytes -e APP_BASE_URL=http://localhost:9090 \
  -e BOOTSTRAP_ADMIN_EMAIL=admin@test.local -e BOOTSTRAP_ADMIN_PASSWORD=test-password-123 -e FILE_UPLOAD_BASE_DIR=/app/uploads sisflow-ticket-service:$1 >/dev/null; }
# UPGRADE=1: the JVM version creates the database first, as in production, and $V then starts on it.
if [ -n "${UPGRADE:-}" ]; then ticket jvm; wait_up ticket 9090; docker rm -f ticket >/dev/null; echo "database migrated by the JVM version"; fi
ticket $V
wait_up ticket 9090 || FAILED=1
docker run -d --name auth "${C[@]}" "${D[@]}" -p 9091:9091 sisflow-auth-service:$V >/dev/null
if [ "$V" = native ]; then A=(-Xmx128m $T); E=(); else A=(); E=(-e "JAVA_TOOL_OPTIONS=$T"); fi
docker run -d --name notification "${C[@]}" "${E[@]}" -p 9092:9092 -v $W:/w -e RESEND_API_KEY=re_test sisflow-notification-service:$V "${A[@]}" >/dev/null
wait_up auth 9091 || FAILED=1; wait_up notification 9092 || FAILED=1
exit ${FAILED:-0}
