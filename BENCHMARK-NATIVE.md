# JVM x GraalVM Native Image

ticket-service, auth-service e notification-service rodam como executável nativo em produção (Railway) desde 25/12/2026.
Os `Dockerfile` da JVM continuam no repositório.

## Produção (Railway)

| Serviço | JVM, mediana de 7 dias | JVM, mín.–máx. | Nativo | Redução (mediana) |
|---|---|---|---|---|
| ticket | 2325 MB | 818–3146 MB | 550 MB | 76% |
| auth | 492 MB | 483–532 MB | 282 MB | 43% |
| notification | 299 MB | 298–300 MB | 115 MB | 62% |
| **Total** | **3116 MB** | | **947 MB** | **70%** |

- O ticket na JVM variava muito. Contra uma leitura baixa dele (924 MB), o total cai de cerca de 1,7 GB para 0,95 GB.
- O nativo foi medido por 28 min (ticket), quase sem uso. Ainda não há uma semana de dados para comparar com a JVM.
- Custo de memória a US$ 10 por GB/mês (preço oficial consultado em 24/12/2026): de US$ 31,2 para US$ 9,5 por mês pela
  mediana. CPU, banco, Redis, RabbitMQ e o mínimo do plano ficam de fora.
- Inicialização no log: ticket 25,5 s na JVM e 5,9 s no nativo; auth 0,63 s e notification 0,59 s no nativo.

## Teste controlado (GitHub Actions, execução 6)

Memória ociosa após 5 min, mediana de 3 containers. Dados e banco descartáveis.

| Serviço | Memória JVM | Memória nativa | Início JVM | Início nativo | Imagem JVM | Imagem nativa |
|---|---|---|---|---|---|---|
| ticket | 783 MB | 188 MB (−76%) | 18,7 s | 3,3 s | 233 MB | 114 MB |
| auth | 434 MB | 98 MB (−77%) | 11,1 s | 0,6 s | 217 MB | 96 MB |
| notification | 243 MB | 45 MB (−81%) | 4,4 s | 0,3 s | 143 MB | 63 MB |
| **Total** | **1460 MB** | **331 MB (−77%)** | | | **593 MB** | **273 MB** |

Build nativo na execução 1 (pico de memória e tempo): ticket 9,7 GB e 6m45; auth 7,8 GB e 4m08; notification 4,0 GB e 2m14.

## Comparação das respostas

1172 chamadas, sem falha de verificação nos dois. Na execução 6, 1094 respostas do nativo foram iguais às da JVM e 78
caíram no limite de requisições (429). Dessas, 74 já tinham dado igual antes. Quatro nunca foram comparadas em nativo:
`PUT /profile/{userId}`, `POST /api/v1/users/{userId}/roles/{roleId}`, `PATCH /work-items/{id}` e
`POST /work-items/{ticketId}/relations`, todas como usuário comum. Diferença aceita: a JVM deixava escapar um campo vazio
`hibernateLazyInitializer` no JSON; o nativo não.

## O que quebrou

- **Produção, 25/12, cerca de 2 min fora do ar:** a primeira versão nativa do ticket não iniciou, porque o Flyway não acha
  migrações Java (V027) em um executável nativo. Houve rollback. Toda migração Java nova precisa entrar em
  `NativeFlywayConfig`; um teste cobra isso. A action agora também inicia o nativo sobre um banco criado pela JVM.
- **Cache:** a segunda leitura de um projeto ou sistema dava 500 no nativo. Entidades avulsas não vão mais para o cache.
- O ticket-service ganhou health check em `/health` no Railway: versão que não responde não entra no ar.

## O que não foi medido

- Client real em produção: nenhum estava conectado. Reconexão e heartbeat só foram exercitados no teste.
- Envio real de e-mail em produção pelo notification nativo.
- Consumo sob uso real e por vários dias.

## Publicar

`scripts/railway-deploy.sh` envia a versão nativa; com `JVM=1`, a da JVM. Os testes ficam em `scripts/native/` e na action
"Native images".
