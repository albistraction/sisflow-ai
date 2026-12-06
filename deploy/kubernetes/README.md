# Kubernetes

The base is production-oriented: stateless services have probes, resource bounds, disruption budgets and autoscaling. It expects PostgreSQL, Redis and RabbitMQ at the service names in `base/configmap.yaml`, plus a `ReadWriteMany` storage class for uploads. In production, point those variables at managed services and pin immutable image tags in `base/kustomization.yaml`.

## One-cluster standalone install

Build and publish the four repository images (`sisflow/ticket-service`, `sisflow/auth-service`, `sisflow/notification-service`, `sisflow/web`), then create the namespace and secrets:

```bash
kubectl create namespace sisflow
kubectl -n sisflow create secret generic sisflow-core-secrets \
  --from-literal=POSTGRES_PASSWORD='change-me' \
  --from-literal=SPRING_DATASOURCE_PASSWORD='change-me' \
  --from-literal=SPRING_RABBITMQ_PASSWORD='change-me' \
  --from-literal=JWT_SECRET='use-at-least-32-random-bytes' \
  --from-literal=APP_ENCRYPTION_SECRET='use-32-random-bytes'
kubectl -n sisflow create secret generic sisflow-notification-secrets \
  --from-literal=RABBITMQ_DEFAULT_PASS='change-me' \
  --from-literal=SPRING_RABBITMQ_PASSWORD='change-me' \
  --from-literal=JWT_SECRET='use-the-same-jwt-secret' \
  --from-literal=RESEND_API_KEY='re_xxx' \
  --from-literal=RESEND_FROM_EMAIL='SisFlow <noreply@example.com>'
kubectl apply -k deploy/kubernetes/overlays/standalone
kubectl -n sisflow rollout status deployment/ticket-service
```

The standalone overlay includes PostgreSQL, Redis and RabbitMQ and uses `http://sisflow.localhost`. Enable an nginx ingress controller or change the Ingress class/host for your cluster.

`RESEND_API_KEY` and `RESEND_FROM_EMAIL` are mounted and consumed only by `notification-service`; auth and ticket services receive only `sisflow-core-secrets` and publish messages through RabbitMQ.
