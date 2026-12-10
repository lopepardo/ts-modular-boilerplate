---
name: api-conventions
description: REST conventions for this modular API (routes, JSON shape, validation, error format, module layering). Use when creating or modifying endpoints, validations or error responses.
disable-model-invocation: true
---

Reference implementation: `src/modules/catalog/` (`http/routes.ts`, `application/useCases/registerBook.ts`, `index.ts`), wired in `src/app.ts`. To start a new module, copy `src/modules/catalog/` (the simple module) and adapt it. Public contract: `docs/openapi.json`, generated from the route schemas (error envelope: `docs/api.md`).

## Naming

- Domain, fields and error messages in **English**.
- Routes: plural, kebab-case resource (`/books`, `/loans`). Register each module's routes with a `prefix` in `src/app.ts`.
- JSON in camelCase. Money, if any, is always integer **cents**, never float.
- Dates in/out are `YYYY-MM-DD`; timestamps are ISO 8601.
- IDs are UUIDs, validated with `z.uuid()`.

In `http/`, send the entity directly when the response schema matches it; add `presenters.ts` only when the DTO differs (e.g. Temporal → ISO). Let errors propagate; never `try/catch` to format responses. Layers and boundaries: `CLAUDE.md` and `.claude/rules/`.

## Status codes

- `POST` create: `201` with the resource. `GET`: `200`. `DELETE`: `204` with no body.

Error statuses (400, 404, 409, 422, 500), the envelope and the framework-level codes are in `docs/api.md` and `src/platform/http/errorMapper.ts`. Give each business error a specific code (e.g. `BOOK_NOT_FOUND`).

## Errors

The envelope is built only in `src/platform/http/errorHandler.ts` (format: `docs/api.md`). Business errors are thrown from use cases, with no HTTP knowledge: `throw new NotFoundError("BOOK_NOT_FOUND", "Book not found")` (classes in `src/shared/errors.ts`).

## Listings

Filters are optional query params validated with Zod. There is no pagination yet, so a listing returns every matching row: a known limitation of this boilerplate, not a pattern to copy onto a large table. Before using a listing with real data, add pagination: document the new shape in `docs/api.md` (conventions) first, since it changes every listing's response, then implement it consistently across listings. Do not silently cap results (e.g. a hidden `take: 100`): the client cannot tell that rows are missing.

## Checklist when changing the API

1. On the route: `tags`, `summary`, `description`, and `errorResponse(...)` listing the error codes of each 4xx status. Use `.describe()` on schema fields whose meaning the constraints do not show.
2. Run `pnpm openapi` and review the `docs/openapi.json` diff.
3. Add or adjust tests in `tests/` using `createTestApp()` (`tests/support/testApp.ts`) + `app.inject` against the real Postgres. See `tests/catalog.test.ts`.
4. Run `pnpm typecheck && pnpm lint && pnpm test`.
