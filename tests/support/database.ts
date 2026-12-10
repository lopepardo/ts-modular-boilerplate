import type { PrismaClient } from "../../src/platform/db/client.js";

/** Empties every table of the module schemas in the dedicated test database. */
export const resetDatabase = async (prisma: PrismaClient): Promise<void> => {
  if (!process.env["DB_NAME"]?.endsWith("_test")) {
    throw new Error("resetDatabase only runs on a database whose name ends with _test");
  }

  const tables = await prisma.$queryRaw<{ schemaname: string; tablename: string }[]>`
    SELECT schemaname, tablename FROM pg_tables
    WHERE schemaname NOT IN ('public', 'information_schema') AND schemaname NOT LIKE 'pg\\_%'`;
  if (tables.length === 0) return;

  const list = tables.map((t) => `"${t.schemaname}"."${t.tablename}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} CASCADE`);
};
