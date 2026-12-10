import type { IdGenerator } from "../../../shared/ids.js";
import type { BookRepository } from "../infra/bookRepository.js";
import { getBookUseCase } from "./useCases/getBook.js";
import { getBookStatusUseCase } from "./useCases/getBookStatus.js";
import { listBooksUseCase } from "./useCases/listBooks.js";
import { registerBookUseCase } from "./useCases/registerBook.js";
import { retireBookUseCase } from "./useCases/retireBook.js";

export const createCatalogUseCases = (deps: { books: BookRepository; generateId: IdGenerator }) => {
  return {
    registerBook: registerBookUseCase(deps),
    getBook: getBookUseCase(deps),
    listBooks: listBooksUseCase(deps),
    retireBook: retireBookUseCase(deps),
    getBookStatus: getBookStatusUseCase(deps),
  };
};

export type CatalogUseCases = ReturnType<typeof createCatalogUseCases>;
