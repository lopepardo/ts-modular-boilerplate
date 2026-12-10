---
paths:
  - "prisma/**"
  - "prisma.config.ts"
  - "src/platform/db/**/*.ts"
---

# Prisma

- Do not edit migrations that were already applied: create a new one.
- After changing `prisma/schema/*.prisma`, run `pnpm db:generate`.
- One Postgres schema per module: new module → `@@schema("<module>")` on its models/enums and add the name to `datasource.schemas` in `base.prisma`.
- No `@relation` to another module's model: store its id as a plain column. Repositories take a `Db` (`createDb(prisma)`) and call `db.client()` inside each method (never in the factory) so they join the active `db.inTransaction`; `db.transactionClient()` (throws outside one) is for `pg_advisory_xact_lock`.
- `db.inTransaction` has no savepoints (nested calls join the outer transaction): a database error aborts the whole transaction. Never catch it inside the transaction and keep querying; let it propagate. Each open transaction holds a pool connection for up to 10s (`TRANSACTION_OPTIONS`): no network calls inside.
- Instants are `DateTime @db.Timestamptz(3)`, never a bare `DateTime` (`timestamp` without time zone).
- Import the client from `./generated/client.js`, not from `@prisma/client`.
- `prisma.config.ts` reads `DB_*` on its own (it does not go through `env.ts`). Without `DB_PASSWORD` the URL is empty: `generate` still works, commands that connect fail.
