import type { Book } from "../../domain/book.js";
import type { BookFilter, BookRepository } from "../../infra/bookRepository.js";

export type ListBooks = (filter: BookFilter) => Promise<Book[]>;

/** Lists every Book, narrowed by the optional search criteria. */
export const listBooksUseCase = (deps: { books: BookRepository }): ListBooks => {
  return (filter) => deps.books.search(filter);
};
