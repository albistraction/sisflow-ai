FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
ARG VITE_API_BASE_URL=/api
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm rebuild @swc/core esbuild && npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine
# Defaults match docker-compose service names; Railway overrides them (see scripts/railway-deploy.sh).
ENV TICKET_SERVICE_URL=http://ticket-service:9090 \
    AUTH_SERVICE_URL=http://auth-service:9091 \
    NGINX_RESOLVER=127.0.0.11 \
    NGINX_ENVSUBST_FILTER="^(TICKET_SERVICE_URL|AUTH_SERVICE_URL|NGINX_RESOLVER)$"
COPY templates/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 8080
