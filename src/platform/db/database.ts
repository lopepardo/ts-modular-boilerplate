import { AsyncLocalStorage } from "node:async_hooks";

import type { Prisma, PrismaClient } from "./generated/client.js";

export type Db = {
  /** The active transaction if there is one, otherwise the root client. Call it inside each method. */
  client: () => PrismaClient | Prisma.TransactionClient;
  /** The active transaction; throws outside one. For `pg_advisory_xact_lock`. */
  transactionClient: () => Prisma.TransactionClient;
  /**
   * Runs `fn` in a transaction, or joins the one already open. There are no savepoints: a database
   * error aborts the whole transaction, so never catch one inside `fn` and keep querying (Postgres
   * answers "current transaction is aborted"); let it propagate and roll back.
   */
  inTransaction: <T>(fn: () => Promise<T>) => Promise<T>;
};

/**
 * Prisma's default interactive timeout (5s) is too short for queued advisory locks. 10s leaves room
 * for them without holding a pool connection for long: every open transaction keeps one, so make no network calls inside.
 */
const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 10_000 };

/** Wraps the Prisma client so repositories can share a transaction without receiving it. */
export const createDb = (prisma: PrismaClient): Db => {
  const storage = new AsyncLocalStorage<Prisma.TransactionClient>();

  return {
    client: () => storage.getStore() ?? prisma,
    transactionClient: () => {
      const tx = storage.getStore();
      if (!tx) throw new Error("transactionClient() called outside a transaction");
      return tx;
    },
    inTransaction: (fn) =>
      storage.getStore()
        ? fn()
        : prisma.$transaction((tx) => storage.run(tx, fn), TRANSACTION_OPTIONS),
  };
};
