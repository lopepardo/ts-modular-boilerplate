import { NotFoundError } from "../../../../shared/errors.js";
import type { Book } from "../../domain/book.js";
import type { BookRepository } from "../../infra/bookRepository.js";

export type GetBook = (id: string) => Promise<Book>;

export const getBookUseCase = (deps: { books: BookRepository }): GetBook => {
  return async (id) => {
    const book = await deps.books.findById(id);
    if (!book) {
      throw new NotFoundError("BOOK_NOT_FOUND", `Book ${id} not found`);
    }
    return book;
  };
};
