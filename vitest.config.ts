import "dotenv/config";
import { defineConfig } from "vitest/config";

import { testDatabaseName } from "./tests/support/testDatabase.js";

/**
 * Tests run on their own database (`${DB_NAME}_test`), created and migrated by the global setup.
 * Only Postgres must be up (`docker compose up -d postgres`).
 */
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    exclude: ["node_modules/**"],
    env: { APP_ENV: "test", DB_NAME: testDatabaseName() },
    globalSetup: ["tests/support/globalSetup.ts"],
    // Every file shares one database: run them one at a time.
    fileParallelism: false,
  },
});
