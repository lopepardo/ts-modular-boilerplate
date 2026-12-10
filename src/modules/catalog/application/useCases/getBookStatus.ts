import type { BookRepository } from "../../infra/bookRepository.js";

/** What other modules may know about a Book: whether it exists and whether it is Retired. */
export type BookStatus = { exists: false } | { exists: true; retired: boolean };

export type GetBookStatus = (id: string) => Promise<BookStatus>;

export const getBookStatusUseCase = (deps: { books: BookRepository }): GetBookStatus => {
  return async (id) => {
    const book = await deps.books.findById(id);
    return book ? { exists: true, retired: book.retired } : { exists: false };
  };
};
