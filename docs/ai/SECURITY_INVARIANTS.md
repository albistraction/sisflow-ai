# Security invariants

These rules are mandatory for every endpoint.

1. **Authentication:** deny by default. Only health, authentication entry points, signed webhooks, branding, and one-time file URLs may be public.
2. **Tenant isolation:** every object lookup includes the current tenant in the query. Return `404` for foreign tenant objects.
3. **Object authorization:** loading an object by tenant is not sufficient. Validate that the caller may view or mutate that specific object.
4. **Function authorization:** configuration and organization mutations require moderator/admin policy; deployment mutations require developer or approver policy.
5. **Input contracts:** accept DTOs, use Bean Validation, cap text/list/page/payload sizes, and reject unknown business enum values.
6. **Output contracts:** never serialize hashes, tokens, secrets, credentials, internal notes, tenant internals, or unnecessary user email addresses.
7. **Browser requests:** authentication cookies are HttpOnly/SameSite; state-changing cookie requests must pass the origin filter.
8. **Tokens:** confirmation, password-reset, and refresh tokens are random and stored only as SHA-256 hashes.
9. **Webhooks:** verify signatures in constant time, cap payload size, bind integration to tenant/project, and never log secrets or complete payloads.
10. **Files:** server-generated names only, content signature validation, allow-listed buckets/types, normalized paths, short-lived one-time download tokens.
11. **Errors:** clients receive stable codes only; stack traces and SQL/internal messages remain server-side.
12. **Tests:** every security bug fix adds a test or static invariant that fails if the vulnerable pattern returns.

Review against the OWASP API Security Top 10, especially BOLA, broken authentication, property-level authorization, resource consumption, function-level authorization, SSRF, misconfiguration, inventory, and unsafe third-party API consumption.
