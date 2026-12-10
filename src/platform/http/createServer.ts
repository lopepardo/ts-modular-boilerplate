import Fastify from "fastify";
import cors from "@fastify/cors";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import { z } from "zod";

import type { AppConfig } from "../config/env.js";
import { buildLoggerOptions } from "../logging/logger.js";
import { errorHandler } from "./errorHandler.js";
import { notFoundHandler } from "./notFoundHandler.js";
import { registerOpenApi } from "./openapi.js";

export type ServerConfig = Pick<AppConfig, "APP_NAME" | "APP_ENV" | "LOG_LEVEL">;

/** Fastify with the cross-cutting setup only: it knows nothing about modules. */
export const createServer = async (config: ServerConfig) => {
  const app = Fastify({
    logger: buildLoggerOptions(config),
  });

  // Zod validates requests and serializes responses from each route's `schema`.
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await registerOpenApi(app, config);

  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler(notFoundHandler);

  await app.register(cors, { origin: "*" });

  app.withTypeProvider<ZodTypeProvider>().get(
    "/health",
    {
      schema: {
        tags: ["Health"],
        summary: "Liveness check",
        response: { 200: z.object({ status: z.literal("ok") }) },
      },
    },
    async (_request, _reply) => ({ status: "ok" as const }),
  );

  return app;
};
