import { execFileSync } from "node:child_process";
import pg from "pg";

import { testDatabaseName } from "./testDatabase.js";

/** Creates the dedicated test database if it is missing and applies the migrations to it. */
export default async function setup(): Promise<void> {
  // Vitest's `env` option only reaches the workers, so the name is derived here too.
  const dbName = testDatabaseName();
  if (!/^[a-z0-9_]+$/.test(dbName)) {
    throw new Error(`Refusing to set up tests on database "${dbName}"`);
  }

  const client = new pg.Client({
    host: process.env["DB_HOST"] ?? "localhost",
    port: Number(process.env["DB_PORT"] ?? 5432),
    user: process.env["DB_USER"] ?? "app",
    password: process.env["DB_PASSWORD"],
    database: "postgres",
  });
  await client.connect();
  try {
    const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [
      dbName,
    ]);
    if (!rowCount) {
      await client.query(`CREATE DATABASE "${dbName}"`);
    }
  } finally {
    await client.end();
  }

  execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
    env: { ...process.env, DB_NAME: dbName },
    stdio: "inherit",
  });
}
