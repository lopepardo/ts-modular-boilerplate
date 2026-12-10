import swagger from "@fastify/swagger";
import type { FastifyInstance } from "fastify";
import { jsonSchemaTransform } from "fastify-type-provider-zod";

import type { AppConfig } from "../config/env.js";

/**
 * Generates the OpenAPI document from the routes' Zod schemas (register it before the routes).
 * `info` is constant so the committed `docs/openapi.json` does not depend on the environment.
 * Swagger UI is a devDependency, loaded only in development.
 */
export const registerOpenApi = async (app: FastifyInstance, config: Pick<AppConfig, "APP_ENV">) => {
  await app.register(swagger, {
    openapi: {
      openapi: "3.0.3",
      info: { title: "Library API", version: "1.0.0" },
    },
    transform: jsonSchemaTransform,
  });

  if (config.APP_ENV === "development") {
    const { default: swaggerUi } = await import("@fastify/swagger-ui");
    await app.register(swaggerUi, { routePrefix: "/docs" });
  }
};
