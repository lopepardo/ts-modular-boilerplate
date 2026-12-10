import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";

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
          body: NewBookSchema,
          response: { 201: BookResponseSchema },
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
          querystring: BookQuerySchema,
          response: { 200: BookListResponseSchema },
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
          params: BookParamsSchema,
          response: { 200: BookResponseSchema },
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
          params: BookParamsSchema,
          response: { 200: BookResponseSchema },
        },
      },
      async (request, reply) => {
        const book = await useCases.retireBook(request.params.id);
        return reply.code(200).send(book);
      },
    );
  };
};
