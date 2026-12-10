import type { Loan } from "../../domain/loan.js";
import type { LoanFilter, LoanRepository } from "../../infra/loanRepository.js";

export type ListLoans = (filter: LoanFilter) => Promise<Loan[]>;

/** Lists every Loan, narrowed by the optional Member and status. */
export const listLoansUseCase = (deps: { loans: LoanRepository }): ListLoans => {
  return (filter) => deps.loans.search(filter);
};
