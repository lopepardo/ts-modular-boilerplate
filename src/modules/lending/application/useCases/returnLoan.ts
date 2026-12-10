import { NotFoundError } from "../../../../shared/errors.js";
import { giveBack, type Loan } from "../../domain/loan.js";
import type { LoanRepository } from "../../infra/loanRepository.js";

export type ReturnLoan = (id: string) => Promise<Loan>;

/** A Member returns an active Loan. Works even if the Book was Retired since. */
export const returnLoanUseCase = (deps: { loans: LoanRepository }): ReturnLoan => {
  return async (id) => {
    const loan = await deps.loans.findById(id);
    if (!loan) {
      throw new NotFoundError("LOAN_NOT_FOUND", `Loan ${id} not found`);
    }
    return deps.loans.markReturned(giveBack(loan));
  };
};
