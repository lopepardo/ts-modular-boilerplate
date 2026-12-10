---
paths:
  - "tests/**/*.ts"
---

# Tests

- Tests run against the real local Postgres (`docker compose up -d postgres`), on a dedicated `<DB_NAME>_test` database that `tests/support/globalSetup.ts` creates and migrates. No in-memory repositories, no fake Prisma and no `vi.mock` of the DB client.
- Build the app with `createTestApp()` from `tests/support/testApp.ts`: it truncates the module tables (`resetDatabase`), wires the real app and returns `cleanup`. Pass `clock: createFakeClock(...)` when time matters.
- Each `createTestApp()` starts from empty tables, so tests need no per-row cleanup; `resetDatabase` refuses to run unless `DB_NAME` ends in `_test`.
- Exercise routes with `app.inject`. Files run one at a time (`fileParallelism: false`) because they share the database.
- Reference pattern: `tests/catalog.test.ts` (one `setup()` per `describe`, `cleanup` in `afterAll`).
- Exception: `tests/domain/*.test.ts` import a module's `domain/` directly (the only internals a test may import), with no database and no app. Cover rule order and boundaries there; end-to-end behavior stays in the HTTP tests.
- Also cover errors: 400 `VALIDATION_ERROR` and the use cases' `BusinessError`s (404/409/422).
