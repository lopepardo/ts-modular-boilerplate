---
paths:
  - "src/modules/**/*.ts"
  - "src/app.ts"
---

# Modules and boundaries

- A module exposes only its `index.ts`; nobody imports another module's internals (ESLint enforces it).
- Cross-module needs: the consumer receives the provider's public API as a dep, typed with `import type { XModule } from "../../../x/index.js"` (usually `Pick<XModule, ...>`); `src/app.ts` passes the instance. A runtime import of another module is rejected by ESLint, and so is the inline `import { type X }` (under `verbatimModuleSyntax` it still loads the module).
- A transaction across modules (`db.inTransaction`) is an exception; if it is needed often, the boundary is wrong. Its mechanics are in `src/platform/db/database.ts`.
- Each module is the only reader/writer of its tables (own Postgres schema, no relations or foreign keys to other modules' tables; their ids are plain columns). Do not add events, an outbox or per-module databases until a real need appears; the rationale and the order to grow are in `README.md`.
- `src/app.ts` is the only place that connects modules; a module's `index.ts` wires only its own layers.
- A new top-level folder under `src/` needs an element and a policy in `eslint.config.js` (section 1); until then ESLint rejects it (`boundaries/no-unknown-files`). Inside a module, keep to `http/`, `application/`, `domain/`, `infra/` and `index.ts`: ESLint classifies any other file there as part of `index.ts`, so a new layer also needs its own element.
- Advisory locks are shared by the whole database: use the two-key form with a module namespace first, `pg_advisory_xact_lock(hashtext('<module>.<thing>'), hashtext(<id>))`.
