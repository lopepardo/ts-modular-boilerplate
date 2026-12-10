---
paths:
  - "src/modules/*/application/**/*.ts"
  - "src/modules/*/domain/**/*.ts"
---

# Application and domain code

- Use cases are factory functions that receive their dependencies (repositories, `generateId`, clock). Never import `fastify`, `zod` or Prisma here; ESLint enforces it.
- Layout: `application/{useCases/*.ts,<name>UseCases.ts}`, entities in `domain/`. No port interfaces: use cases take the concrete repository from `infra/` (type = `ReturnType<typeof createXRepository>`), with deps typed inline (`{ books, generateId }`). `<name>UseCases.ts` builds the use-case object and exports its type. A repository method annotates its return with the domain type so Prisma types do not leak.
- A use case that needs a transaction takes `db: Pick<Db, "inTransaction">`, never the whole `Db`: queries (including raw SQL) belong in `infra/`.
- Throw `BusinessError` subclasses from `src/shared/errors.ts`; never HTTP statuses.
- Endpoints and HTTP errors: the `api-conventions` skill.

## Domain style: immutable data and functions

`domain/` holds immutable data and pure functions, with no classes and no I/O, and imports only `shared/` (errors). ESLint enforces the imports alone, so keep the rest by hand. Pick the shape by what the piece is; `lending` is the reference.

- **Entity with rules or state transitions** (`Loan`): a `Readonly` type plus functions named after it. One creates it by applying the rules (`borrow`); each transition returns a copy (`giveBack` → `{ ...loan, status: "returned" }`). Every other layer gets entities from these functions; `infra` only maps stored rows (`toLoan`). `Readonly` stops mutation, not copies, so this is a convention the review checks.
- **Plain data without rules** (`Book`): a `type`. Add functions when it gains a rule.
- **States with different fields**: a discriminated union (`ActiveLoan | ReturnedLoan`), never optional fields. Not needed while the states share one shape.
- **Value object**: only when a concept gets rules of its own shared by several entities; same style (immutable type + functions named after it).
- **Instants** are `Temporal.Instant` (immutable). `Date` appears only in `infra`, at the Prisma boundary. Time enters as a parameter (`now` from the injected `Clock`); the domain never reads the system clock.
- **A rule over an owner's siblings** (a Member's active Loans): the function receives them, and the use case runs inside `db.inTransaction`: `lockMember` (`pg_advisory_xact_lock`) → `findActiveByMember` → pure `borrow` → `add`. Every writer of that rule takes the same lock; the unique index is the last guard (`P2002` → `ConflictError`).
- Unit-test domain code without the database in `tests/domain/`.
