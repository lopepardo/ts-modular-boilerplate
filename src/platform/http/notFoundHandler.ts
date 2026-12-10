import type { FastifyReply, FastifyRequest } from "fastify";

import type { ErrorBody } from "./errorSchemas.js";

export const notFoundHandler = (request: FastifyRequest, reply: FastifyReply) => {
  const body: ErrorBody = {
    error: {
      code: "ROUTE_NOT_FOUND",
      message: "Route not found",
      traceId: request.id,
    },
  };
  return reply.code(404).send(body);
};
