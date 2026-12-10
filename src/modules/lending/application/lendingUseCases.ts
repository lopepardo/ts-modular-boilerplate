import type { Clock } from "../../../shared/clock.js";
import type { IdGenerator } from "../../../shared/ids.js";
import type { Db } from "../../../platform/db/database.js";
import type { CatalogModule } from "../../catalog/index.js";
import type { LoanRepository } from "../infra/loanRepository.js";
import { borrowBookUseCase } from "./useCases/borrowBook.js";
import { getLoanUseCase } from "./useCases/getLoan.js";
import { listLoansUseCase } from "./useCases/listLoans.js";
import { returnLoanUseCase } from "./useCases/returnLoan.js";

export const createLendingUseCases = (deps: {
  db: Pick<Db, "inTransaction">;
  loans: LoanRepository;
  catalog: Pick<CatalogModule, "getBookStatus">;
  generateId: IdGenerator;
  clock: Clock;
}) => {
  return {
    borrowBook: borrowBookUseCase(deps),
    returnLoan: returnLoanUseCase(deps),
    getLoan: getLoanUseCase(deps),
    listLoans: listLoansUseCase(deps),
  };
};

export type LendingUseCases = ReturnType<typeof createLendingUseCases>;
