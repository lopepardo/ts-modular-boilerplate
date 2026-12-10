# ts-modular-boilerplate

Feature-first modular monolith (Fastify + Prisma + PostgreSQL). Example domain: a library with `catalog` (simple module) and `lending` (rich domain). Before changing the architecture, read `README.md` §Decisiones (Spanish; the reasoning behind each decision).

## Things that are not obvious from the code

- `src/app.ts` connects modules to each other and to shared infrastructure; each module's `index.ts` wires its own layers; `main.ts` creates the env and the Prisma client. `buildApp(deps)` is separate from `main.ts` so tests can use `app.inject`.
- `lending` reaches `catalog` through its public API (`import type` only); `app.ts` wires the instance.
- `src/platform/db/generated/` is generated: run `pnpm db:generate` after cloning and after every change to `prisma/schema/*.prisma`, or tsc/dev/lint fail.
- Boundaries are enforced by ESLint (`eslint.config.js`, tested in `tests/architecture-rules.test.ts`). A new top-level folder needs an element there, or `boundaries/no-unknown-files` fails.
- Use cases are factory functions that receive their dependencies. Tests exercise the real app on a real Postgres test database (`.claude/rules/tests.md`).
- Repositories call `db.client()` inside each method; transaction rules are in `src/platform/db/database.ts`.
- Use cases throw `BusinessError` subclasses (`src/shared/errors.ts`); handlers never catch. `platform/http/errorMapper.ts` maps them to HTTP.
- The routes' Zod schemas are the only source of the HTTP contract; `docs/openapi.json` is generated from them and a test fails if it is stale. Lists are not paginated yet (`docs/api.md`).
- `platform/config/env.ts` fails fast on an invalid environment; the rest of the code never reads `process.env`. Document new variables there and in `.env.example`.

## Where things are documented

Each rule and its explanation live only in their owner; elsewhere put a link or, at most, a one-line imperative with no figures or details (numbers like timeouts or limits are what diverge).

| Topic                                    | Owner                                                                                                 |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Why the architecture is the way it is    | `README.md` §Decisiones (Spanish)                                                                     |
| Module boundaries                        | `eslint.config.js` (enforces) + `.claude/rules/modules.md` (what the lint cannot see)                 |
| Transactions                             | comments in `src/platform/db/database.ts`                                                             |
| Domain style, use cases                  | `.claude/rules/application.md`                                                                        |
| Tests                                    | `.claude/rules/tests.md`                                                                              |
| Prisma and migrations                    | `.claude/rules/prisma.md`                                                                             |
| HTTP contract                            | route schemas → `docs/openapi.json`; wire format and error envelope: `docs/api.md` + `errorMapper.ts` |
| REST conventions (naming, 2xx, listings) | `.claude/skills/api-conventions/SKILL.md`                                                             |
| Starting a project, quick start          | `README.md`                                                                                           |
| Commands                                 | `package.json`; `README.md` lists them, `CLAUDE.md` only the non-obvious ones                         |

## Commands

- First time: see `README.md` §Ejecutar localmente (needs `DB_PASSWORD` in `.env` and Postgres up).
- `pnpm test -- tests/catalog.test.ts` for one file, `pnpm test -- -t "name"` for one test. Postgres must be up and migrated.
- `pnpm openapi` regenerates `docs/openapi.json`.
- `docker compose --profile app up --build -d` runs the production image locally (the plain `docker compose up -d postgres` does not start the api). Migrations are manual.
- Before considering something done: `pnpm check`. If you changed an endpoint, status code or error code, run `pnpm openapi`, review the `docs/openapi.json` diff and update the test.

## Conventions

- Relative imports with the `.js` extension (ESM); `import type` for types (`verbatimModuleSyntax`).
- `exactOptionalPropertyTypes` is on: no explicit `undefined` in optional props (conditional spread).
- Branches `feat/…` and `fix/…`; Conventional Commits.
- Everything is in English (code, docs, domain terms, error messages) except `README.md`, which is in Spanish.
- Domain terms are defined in `CONTEXT.md` (Book, Retired, Member, Loan, DueDate, Overdue); use them in code, tests and docs.
