import { randomUUID } from "node:crypto";

import { buildApp } from "../../src/app.js";
import { loadEnv } from "../../src/platform/config/env.js";
import { createPrismaClient } from "../../src/platform/db/client.js";
import type { Clock } from "../../src/shared/clock.js";
import { resetDatabase } from "./database.js";
import { testConfig } from "./testConfig.js";

type TestAppOptions = {
  clock?: Clock;
};

/**
 * The app with the real Prisma repositories on the dedicated test database, which is emptied
 * before the app is built.
 */
export const createTestApp = async ({ clock }: TestAppOptions = {}) => {
  const prisma = createPrismaClient(loadEnv());
  await resetDatabase(prisma);

  const app = await buildApp({
    config: testConfig,
    prisma,
    generateId: () => randomUUID(),
    ...(clock && { clock }),
  });

  return {
    app,
    prisma,
    /** Closes the app and releases the connection. */
    cleanup: async () => {
      try {
        await app.close();
      } finally {
        await prisma.$disconnect();
      }
    },
  };
};
