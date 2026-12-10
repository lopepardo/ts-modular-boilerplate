import type { PrismaClient } from "./platform/db/client.js";
import { createDb } from "./platform/db/database.js";
import { createServer, type ServerConfig } from "./platform/http/createServer.js";

import { systemClock, type Clock } from "./shared/clock.js";
import { uuidGenerator, type IdGenerator } from "./shared/ids.js";

import { createCatalogModule } from "./modules/catalog/index.js";
import { createLendingModule } from "./modules/lending/index.js";

export type AppDeps = {
  config: ServerConfig;
  prisma: PrismaClient;
  /** Tests inject a deterministic id generator and clock; omitted, the real ones are used. */
  generateId?: IdGenerator;
  clock?: Clock;
};

/** Composition root: wires modules to their infrastructure. */
export const buildApp = async (deps: AppDeps) => {
  const { config, prisma, generateId = uuidGenerator, clock = systemClock } = deps;

  const app = await createServer(config);

  const db = createDb(prisma);

  const catalog = createCatalogModule({ db, generateId });
  await app.register(catalog.routes, { prefix: "/books" });

  const lending = createLendingModule({ db, generateId, clock, catalog });
  await app.register(lending.routes, { prefix: "/loans" });

  return app;
};
