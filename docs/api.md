# Library API

The endpoint contract (paths, parameters, schemas, status codes and error `code`s per endpoint) is generated from the routes' Zod schemas into [`openapi.json`](openapi.json). Regenerate it with `pnpm openapi` and review the diff; a test fails if it is stale. In development, Swagger UI is served at `/docs`.

Invalid input (body, query or params) returns `400` `VALIDATION_ERROR` with `details`, a list of `{ "in", "path", "message" }` where `in` is `body`, `params`, `querystring` or `headers` and `path` is the dotted field path (empty when the whole `in` value is invalid, e.g. a body that is an array). Business-rule failures use `404`, `409` or `422` with a specific `code`. Every error has the shape `{ "error": { "code", "message", "traceId" } }`.

Errors that do not come from a module's rules:

| Status | `code`                   | When                                                                             |
| ------ | ------------------------ | -------------------------------------------------------------------------------- |
| `400`  | `INVALID_JSON`           | Request body is empty or not valid JSON.                                         |
| `404`  | `ROUTE_NOT_FOUND`        | No route matches the request.                                                    |
| `413`  | `PAYLOAD_TOO_LARGE`      | Request body is too large.                                                       |
| `415`  | `UNSUPPORTED_MEDIA_TYPE` | Unsupported `Content-Type`.                                                      |
| `4xx`  | `BAD_REQUEST`            | Any other client error from the server framework (status kept, generic message). |
| `500`  | `INTERNAL_SERVER_ERROR`  | Unexpected error; the message is always generic.                                 |

## Conventions

- JSON fields are camelCase.
- Ids are UUIDs.
- Timestamps are ISO 8601 in UTC with millisecond precision; dates without a time are `YYYY-MM-DD`.
- Money, if any, is an integer amount of cents.
- List endpoints are not paginated yet: they return every matching row.
