import type { IdGenerator } from "../../../../shared/ids.js";
import type { Book } from "../../domain/book.js";
import type { BookRepository } from "../../infra/bookRepository.js";

export type RegisterBook = (input: {
  title: string;
  author: string;
  isbn: string;
}) => Promise<Book>;

/** Every registration creates a new Book, even for an ISBN already present. */
export const registerBookUseCase = (deps: {
  books: BookRepository;
  generateId: IdGenerator;
}): RegisterBook => {
  return (input) => {
    const id = deps.generateId();
    return deps.books.add({ id, ...input, retired: false });
  };
};
