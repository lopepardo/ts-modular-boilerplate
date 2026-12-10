import { afterEach, describe, expect, it, vi } from "vitest";

import type { PrismaClient } from "../src/platform/db/client.js";
import { resetDatabase } from "./support/database.js";
import { testDatabaseName } from "./support/testDatabase.js";

describe("testDatabaseName", () => {
  it("appends _test to the base name", () => {
    expect(testDatabaseName("app")).toBe("app_test");
  });

  it("is idempotent when the name already ends in _test", () => {
    expect(testDatabaseName("app_test")).toBe("app_test");
  });
});

describe("resetDatabase", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("refuses to run when DB_NAME does not end in _test", async () => {
    vi.stubEnv("DB_NAME", "app");
    // Never reached: the guard throws before any query, and a query here would fail loudly.
    const prisma = {} as PrismaClient;

    await expect(resetDatabase(prisma)).rejects.toThrow("_test");
  });
});
