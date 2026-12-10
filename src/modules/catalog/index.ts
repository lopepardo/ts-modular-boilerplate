import type { FastifyPluginAsync } from "fastify";

import type { Db } from "../../platform/db/database.js";
import type { IdGenerator } from "../../shared/ids.js";
import { createCatalogUseCases } from "./application/catalogUseCases.js";
import type { GetBookStatus } from "./application/useCases/getBookStatus.js";
import { bookRoutes } from "./http/routes.js";
import { createBookRepository } from "./infra/bookRepository.js";

/*
 * Public surface, used by app.ts and tests; other modules may only `import type` from here.
 * Expose only what a consumer uses today; `domain` types travel in the use cases' return types.
 */
export type { BookStatus } from "./application/useCases/getBookStatus.js";

export type CatalogModule = {
  routes: FastifyPluginAsync;
  /** Whether a Book exists and is Retired: all other modules need to know. */
  getBookStatus: GetBookStatus;
};

export const createCatalogModule = (deps: { db: Db; generateId: IdGenerator }): CatalogModule => {
  const useCases = createCatalogUseCases({
    books: createBookRepository(deps.db),
    generateId: deps.generateId,
  });
  return {
    routes: bookRoutes(useCases),
    getBookStatus: useCases.getBookStatus,
  };
};
