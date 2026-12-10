import { Prisma } from "../../../platform/db/generated/client.js";
import type { Db } from "../../../platform/db/database.js";
import { NotFoundError } from "../../../shared/errors.js";
import type { Book } from "../domain/book.js";

/**
 * Search criteria, all optional and combined with AND. `title` and `author`
 * match a case-insensitive part of the text; `isbn` matches exactly.
 */
export type BookFilter = {
  title?: string;
  author?: string;
  isbn?: string;
  retired?: boolean;
};

/** `db.client()` is called inside each method so the repository joins any open transaction. */
export const createBookRepository = (db: Db) => {
  return {
    add: (book: Book): Promise<Book> => {
      return db.client().book.create({ data: book });
    },

    /** Replaces an existing Book. Throws `NotFoundError("BOOK_NOT_FOUND")` if it no longer exists. */
    update: async (book: Book): Promise<Book> => {
      try {
        return await db.client().book.update({ where: { id: book.id }, data: book });
      } catch (error) {
        // P2025: the record to update does not exist (e.g. removed after `findById`).
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
          throw new NotFoundError("BOOK_NOT_FOUND", `Book ${book.id} not found`, {
            cause: error,
          });
        }
        throw error;
      }
    },

    findById: (id: string): Promise<Book | null> => {
      return db.client().book.findUnique({ where: { id } });
    },

    /** Ordered by title, then id, so results are stable. */
    search: ({ title, author, isbn, retired }: BookFilter): Promise<Book[]> => {
      return db.client().book.findMany({
        where: {
          ...(title !== undefined && { title: { contains: title, mode: "insensitive" } }),
          ...(author !== undefined && { author: { contains: author, mode: "insensitive" } }),
          ...(isbn !== undefined && { isbn }),
          ...(retired !== undefined && { retired }),
        },
        orderBy: [{ title: "asc" }, { id: "asc" }],
      });
    },
  };
};

export type BookRepository = ReturnType<typeof createBookRepository>;
