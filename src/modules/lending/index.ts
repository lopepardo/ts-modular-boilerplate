import type { FastifyPluginAsync } from "fastify";

import type { Db } from "../../platform/db/database.js";
import type { Clock } from "../../shared/clock.js";
import type { IdGenerator } from "../../shared/ids.js";
import type { CatalogModule } from "../catalog/index.js";
import { createLendingUseCases } from "./application/lendingUseCases.js";
import { loanRoutes } from "./http/routes.js";
import { createLoanRepository } from "./infra/loanRepository.js";

/*
 * Public surface, used by app.ts and tests; other modules may only `import type` from here.
 * Lending reaches catalog through its public API (a type-only import), wired in app.ts.
 */

/** No other module consumes lending yet: expose a use case here when one does. */
export type LendingModule = {
  routes: FastifyPluginAsync;
};

export const createLendingModule = (deps: {
  db: Db;
  generateId: IdGenerator;
  clock: Clock;
  catalog: Pick<CatalogModule, "getBookStatus">;
}): LendingModule => {
  const useCases = createLendingUseCases({ ...deps, loans: createLoanRepository(deps.db) });
  return {
    routes: loanRoutes({ useCases, clock: deps.clock }),
  };
};
