import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";

import { errorResponse } from "../../../platform/http/errorSchemas.js";
import type { CatalogUseCases } from "../application/catalogUseCases.js";
import {
  BookListResponseSchema,
  BookParamsSchema,
  BookQuerySchema,
  BookResponseSchema,
  NewBookSchema,
} from "./schemas.js";

export const bookRoutes = (useCases: CatalogUseCases): FastifyPluginAsync => {
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>();

    app.post(
      "/",
      {
        schema: {
          tags: ["Books"],
          summary: "Register a Book",
          description:
            "Every call creates a new Book, even with an ISBN that is already registered.",
          body: NewBookSchema,
          response: { 201: BookResponseSchema, 400: errorResponse("VALIDATION_ERROR") },
        },
      },
      async (request, reply) => {
        const book = await useCases.registerBook(request.body);
        return reply.code(201).send(book);
      },
    );

    app.get(
      "/",
      {
        schema: {
          tags: ["Books"],
          summary: "List Books",
          description:
            "Filters combine with AND. Ordered by `title`, then `id`. Not paginated yet: returns every matching row.",
          querystring: BookQuerySchema,
          response: { 200: BookListResponseSchema, 400: errorResponse("VALIDATION_ERROR") },
        },
      },
      async (request, reply) => {
        const { title, author, isbn, retired } = request.query;
        const books = await useCases.listBooks({
          ...(title !== undefined && { title }),
          ...(author !== undefined && { author }),
          ...(isbn !== undefined && { isbn }),
          ...(retired !== undefined && { retired }),
        });
        return reply.code(200).send(books);
      },
    );

    app.get(
      "/:id",
      {
        schema: {
          tags: ["Books"],
          summary: "View a Book",
          params: BookParamsSchema,
          response: {
            200: BookResponseSchema,
            400: errorResponse("VALIDATION_ERROR"),
            404: errorResponse("BOOK_NOT_FOUND"),
          },
        },
      },
      async (request, reply) => {
        const book = await useCases.getBook(request.params.id);
        return reply.code(200).send(book);
      },
    );

    app.post(
      "/:id/retire",
      {
        schema: {
          tags: ["Books"],
          summary: "Retire a Book",
          description:
            "Takes the Book out of circulation. It stays in the catalog and can still be viewed: Books are never deleted. Idempotent: retiring a Book that is already Retired succeeds and changes nothing.",
          params: BookParamsSchema,
          response: {
            200: BookResponseSchema,
            400: errorResponse("VALIDATION_ERROR"),
            404: errorResponse("BOOK_NOT_FOUND"),
          },
        },
      },
      async (request, reply) => {
        const book = await useCases.retireBook(request.params.id);
        return reply.code(200).send(book);
      },
    );
  };
};
