# Auditoria de segurança — 2026-08-12

## Escopo e limite

Revisão estática dos endpoints dos serviços `ticket-service` e `auth-service`, filtros HTTP, persistência, isolamento multi-tenant, webhooks, uploads, serialização e configuração Docker. O inventário gerado em `docs/ai/ENDPOINT_INDEX.md` contém todos os endpoints detectados no código.

Esta revisão não substitui pentest dinâmico, DAST, análise de dependências/CVEs ou revisão da infraestrutura externa. Não existe garantia honesta de “zero vulnerabilidades”; o objetivo foi remover falhas verificáveis e criar barreiras contra regressões.

## Resultado

| Categoria | Estado da revisão estática |
|---|---|
| Isolamento multi-tenant e BOLA/IDOR | Falhas identificadas corrigidas no código |
| Autenticação, sessão e CSRF | Falhas identificadas corrigidas no código |
| Autorização por função | Políticas adicionais aplicadas |
| Segredos, tokens e serialização | Hardening aplicado |
| Payloads, DTOs e webhooks | Limites e validações aplicados |
| Pentest/DAST e CVEs | Pendente de execução no ambiente de deploy |

## Falhas corrigidas

### Críticas

1. **BOLA/IDOR em leituras de work items.** Busca global, query system, roadmap, filhos e relações podiam retornar objetos do mesmo tenant que um cliente não deveria visualizar. As consultas agora carregam restrição de visibilidade e os endpoints aplicam `validateCanViewTicket`.
2. **BOLA/IDOR em mutações.** Patch, movimentação no board, relações, anexos, homologação, transferência e apontamento de horas ganharam validação do objeto carregado por tenant.

### Altas

1. **CSRF em autenticação por cookie.** Escritas com `sisflow_access` ou `sisflow_refresh` exigem `Origin` na allowlist. Bearer tokens e webhooks assinados continuam compatíveis.
2. **Broken Function Level Authorization.** Operações administrativas, times/sprints/labels, suporte e delivery receberam uma política central adicional. Regras específicas permanecem no domínio.
3. **Tokens persistidos em claro.** Confirmação, redefinição e refresh passam a ser persistidos como SHA-256; o valor bruto existe apenas no envio/resposta inicial.
4. **Campos sensíveis serializáveis.** E-mail, hash de senha, tenant/customer internos e notas privadas não são expostos pela serialização padrão.
5. **Consultas sem tenant.** Filas, anexos, homologação, auditoria e perfis foram migrados para lookups tenant-aware.
6. **Confiança em IP forjado.** Cabeçalhos de proxy só são aceitos com `APP_TRUST_PROXY_HEADERS=true`; a aplicação não confia arbitrariamente em cabeçalhos enviados pelo cliente.

### Médias e defesa em profundidade

- Limite de 1 MiB nos webhooks antes do parse.
- Limites de tamanho e validação semântica em DTOs de tickets, interações, anexos, consultas, autenticação e SCM.
- URLs de anexos restritas ao namespace servido pela aplicação.
- Segredos de webhook exigem entropia mínima e tokens SCM têm limite.
- CSP, frame deny, `base-uri`, `form-action` e content-type hardening.
- Login desconhecido deixa de confirmar a existência da conta/tenant.
- Autenticação legada no serviço principal deixou de ser rota pública.
- OpenAPI documenta Bearer/cookie e fica desabilitado por padrão.
- `springdoc-openapi` foi alinhado à linha 3.x compatível com Spring Boot 4; a versão 2.5 anterior era destinada ao Boot 3.2.
- Testes de regressão cobrem a barreira de origem para cookie.
- Erros usam códigos estáveis, sem stack trace ao cliente.

## Invariantes obrigatórios

1. Nunca usar `findById` para recurso de tenant em fluxo HTTP; usar lookup `...AndTenant...`.
2. Tenant scope não é autorização por objeto. Após carregar ticket, chamar `validateCanViewTicket`, `validateCanUpdateTicket` ou regra equivalente.
3. Não retornar entidade que contenha segredo; preferir DTO e manter `@JsonIgnore` como última barreira.
4. Toda escrita via cookie deve atravessar `BrowserRequestOriginFilter`.
5. Webhook público deve validar assinatura antes de processar e limitar o corpo.
6. Endpoint administrativo precisa de regra de função e, quando aplicável, permissão granular.

As mesmas regras estão em `docs/ai/SECURITY_INVARIANTS.md` para consumo rápido por agentes.

## Mudança operacional importante

Tokens de confirmação, reset e refresh anteriores são incompatíveis com o armazenamento por hash. Após o deploy, sessões antigas podem exigir novo login e links antigos devem ser reemitidos. Não apague banco ou volumes.

## Checklist de produção

- Use HTTPS e `AUTH_COOKIE_SECURE=true`.
- Defina `CORS_ALLOWED_ORIGINS` apenas com origens reais, sem `*`.
- Gere `JWT_SECRET` e `APP_ENCRYPTION_SECRET` aleatórios e distintos; nunca faça commit.
- Use `APP_TRUST_PROXY_HEADERS=true` somente atrás de proxy controlado que sobrescreva cabeçalhos.
- Mantenha `SWAGGER_ENABLED=false`; habilite temporariamente em rede administrativa.
- Não publique portas de RabbitMQ, PostgreSQL ou Redis.
- Rotacione token SCM e segredo de webhook após suspeita de exposição.
- Execute SCA, SAST e DAST autenticado no pipeline antes da produção.
- Faça backup testado antes de migrations e monitore 401/403/413/429.

## Riscos residuais

- Executar pentest autenticado com dois tenants e quatro níveis de papel.
- Adicionar testes de integração PostgreSQL por família de endpoint.
- Verificar CVEs das imagens e dependências a cada merge.
- Modelar autorização por projeto/time caso projetos passem a ser privados entre desenvolvedores do mesmo tenant.
- Revisar retenção, LGPD, exportação e exclusão conforme a operação real.
