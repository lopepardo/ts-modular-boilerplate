import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";

import { loadEnv } from "../src/platform/config/env.js";
import { createPrismaClient } from "../src/platform/db/client.js";
import { createDb } from "../src/platform/db/database.js";

describe("createDb", () => {
  const prisma = createPrismaClient(loadEnv());
  const db = createDb(prisma);
  const ids: string[] = [];

  const createBook = () => {
    const id = randomUUID();
    ids.push(id);
    return db.client().book.create({
      data: { id, title: "Dune", author: "Herbert", isbn: "1", retired: false },
    });
  };
  const count = () => prisma.book.count({ where: { id: { in: ids } } });

  afterAll(async () => {
    try {
      await prisma.book.deleteMany({ where: { id: { in: ids } } });
    } finally {
      await prisma.$disconnect();
    }
  });

  it("rolls back what was written when the function throws", async () => {
    await expect(
      db.inTransaction(async () => {
        await createBook();
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await count()).toBe(0);
  });

  it("commits when the function succeeds", async () => {
    await db.inTransaction(createBook);
    expect(await count()).toBe(1);
  });

  it("joins the outer transaction when nested, so the outer rollback undoes both", async () => {
    const before = await count();
    const start = ids.length;
    await expect(
      db.inTransaction(async () => {
        await createBook();
        await db.inTransaction(createBook);
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(ids.length - start).toBe(2);
    expect(await count()).toBe(before);
  });

  it("throws from transactionClient() outside a transaction", () => {
    expect(() => db.transactionClient()).toThrow();
  });
});
