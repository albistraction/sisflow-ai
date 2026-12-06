# Docker Compose

A raiz contém a stack completa: frontend/Nginx, ticket-service, auth-service, notification-service, PostgreSQL, Redis e RabbitMQ.

```bash
cp .env.example .env
docker compose up --build
```

A aplicação fica em `http://localhost:${APP_PORT:-3000}`. Somente essa porta é publicada; as portas dos bancos, filas e APIs são internas à rede Compose.

A referência canônica, incluindo variáveis obrigatórias e o fluxo RabbitMQ/Resend, está em [Variáveis de ambiente](../ENVIRONMENT.md). Não copie segredos para arquivos versionados.

Para acompanhar a entrega de e-mail:

```bash
docker compose logs -f auth-service notification-service rabbitmq
```
