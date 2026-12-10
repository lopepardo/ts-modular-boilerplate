import { NotFoundError } from "../../../../shared/errors.js";
import type { Loan } from "../../domain/loan.js";
import type { LoanRepository } from "../../infra/loanRepository.js";

export type GetLoan = (id: string) => Promise<Loan>;

/** Finds a Loan by id. Whether it is Overdue is derived by the caller from the clock. */
export const getLoanUseCase = (deps: { loans: LoanRepository }): GetLoan => {
  return async (id) => {
    const loan = await deps.loans.findById(id);
    if (!loan) {
      throw new NotFoundError("LOAN_NOT_FOUND", `Loan ${id} not found`);
    }
    return loan;
  };
};
