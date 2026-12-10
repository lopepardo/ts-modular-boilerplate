import type { Db } from "../../../../platform/db/database.js";
import { ConflictError, NotFoundError } from "../../../../shared/errors.js";
import type { Clock } from "../../../../shared/clock.js";
import type { IdGenerator } from "../../../../shared/ids.js";
import type { CatalogModule } from "../../../catalog/index.js";
import { borrow, type Loan } from "../../domain/loan.js";
import type { LoanRepository } from "../../infra/loanRepository.js";

export type BorrowBook = (input: { memberId: string; bookId: string }) => Promise<Loan>;

/** A Member borrows a Book that exists, is not Retired and has no active Loan, within the Member rules. */
export const borrowBookUseCase = (deps: {
  /** Only the transaction boundary: queries go through the repositories in `infra/`. */
  db: Pick<Db, "inTransaction">;
  loans: LoanRepository;
  /** Catalog's public API, wired in app.ts. */
  catalog: Pick<CatalogModule, "getBookStatus">;
  generateId: IdGenerator;
  clock: Clock;
}): BorrowBook => {
  return async ({ memberId, bookId }) => {
    const book = await deps.catalog.getBookStatus(bookId);
    if (!book.exists) {
      throw new NotFoundError("BOOK_NOT_FOUND", `Book ${bookId} not found`);
    }
    if (book.retired) {
      throw new ConflictError("BOOK_RETIRED", `Book ${bookId} is retired and cannot be lent`);
    }

    return deps.db.inTransaction(async () => {
      await deps.loans.lockMember(memberId);
      const memberActiveLoans = await deps.loans.findActiveByMember(memberId);
      const loan = borrow(
        { id: deps.generateId(), bookId, memberId, now: deps.clock.now() },
        memberActiveLoans,
      );
      return deps.loans.add(loan);
    });
  };
};
