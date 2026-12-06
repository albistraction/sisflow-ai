# SisFlow agent entry point

Read the minimum context needed for the task. Do not scan the whole repository first.

1. Start at `docs/ai/README.md`.
2. Use `docs/ai/FILE_INDEX.md` to locate code by responsibility.
3. Use `docs/ai/ENDPOINT_INDEX.md` for routes and security expectations.
4. Load one context pack from `docs/ai/CONTEXT_PACKS.md`.
5. Before backend changes, read `docs/ai/SECURITY_INVARIANTS.md`.

After adding, removing, or moving an endpoint/source file, run:

```powershell
./scripts/generate-ai-map.ps1
```

Keep controllers thin, tenant-scope every database lookup, use DTOs for input, never serialize secrets, and add a regression test for every authorization fix.
