# SisFlow AI development map

This directory is the token-efficient entry point for AI-assisted development.

## Fast routing

| Task | Read first | Then inspect |
|---|---|---|
| Find an endpoint | `ENDPOINT_INDEX.md` | Its controller, DTO, service, repository |
| Find a source file | `FILE_INDEX.md` | Only the matching domain files |
| Find documentation | `DOCUMENT_INDEX.md` | Only the relevant guide or report |
| Change security | `SECURITY_INVARIANTS.md` | Security filters plus affected service |
| Change product behavior | `CONTEXT_PACKS.md` | Relevant backend and frontend route |
| Change deployment | `../ENVIRONMENT.md` | `docker-compose.yml`, Dockerfiles, `deploy/` |
| Understand the system | `../ARCHITECTURE.md` | One context pack, not every source file |
| Use the product | `../USER_GUIDE.md` | In-app `/app/docs` documentation center |

## Context budget rules

- Prefer indexes and contracts over entire directories.
- Read controller → DTO → service → repository for one workflow.
- Read entities only when persistence or serialization changes.
- Read migrations only for schema changes.
- Run focused tests first, then the full build.
- Regenerate indexes after structural changes.

Generated indexes are navigation aids. `/v3/api-docs` remains the runtime API contract.
