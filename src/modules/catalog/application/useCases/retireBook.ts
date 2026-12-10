import { NotFoundError } from "../../../../shared/errors.js";
import type { Book } from "../../domain/book.js";
import type { BookRepository } from "../../infra/bookRepository.js";

export type RetireBook = (id: string) => Promise<Book>;

/** Idempotent: retiring a Retired Book succeeds and changes nothing. Books are never deleted. */
export const retireBookUseCase = (deps: { books: BookRepository }): RetireBook => {
  return async (id) => {
    const book = await deps.books.findById(id);
    if (!book) {
      throw new NotFoundError("BOOK_NOT_FOUND", `Book ${id} not found`);
    }
    if (book.retired) {
      return book;
    }
    return deps.books.update({ ...book, retired: true });
  };
};
