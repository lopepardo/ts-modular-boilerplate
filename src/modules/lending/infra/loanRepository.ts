import { Prisma } from "../../../platform/db/generated/client.js";
import type { Db } from "../../../platform/db/database.js";
import { ConflictError } from "../../../shared/errors.js";
import type { Loan, LoanStatus } from "../domain/loan.js";

type LoanRow = {
  id: string;
  bookId: string;
  memberId: string;
  status: LoanStatus;
  borrowedAt: Date;
  dueDate: Date;
};

export type LoanFilter = {
  memberId?: string;
  status?: LoanStatus;
};

/** Maps a stored row without re-applying the rules: they held when the Loan was written. */
const toLoan = (row: LoanRow): Loan => ({
  ...row,
  borrowedAt: row.borrowedAt.toTemporalInstant(),
  dueDate: row.dueDate.toTemporalInstant(),
});

const toDate = (instant: Temporal.Instant) => new Date(instant.epochMilliseconds);

/** `db.client()` is called inside each method so the repository joins any open transaction. */
export const createLoanRepository = (db: Db) => {
  return {
    /**
     * Serializes this Member's borrowings until the surrounding transaction ends; call it first,
     * inside `db.inTransaction`. The per-Member rules hold only if every writer takes this lock.
     * Relies on READ COMMITTED (the default) so the next read sees the previous holder's commit.
     * Advisory locks are shared by the whole database: the first key namespaces this one.
     */
    lockMember: async (memberId: string): Promise<void> => {
      await db.transactionClient()
        .$executeRaw`SELECT pg_advisory_xact_lock(hashtext('lending.member'), hashtext(${memberId}))`;
    },

    findActiveByMember: async (memberId: string): Promise<Loan[]> => {
      const rows = await db.client().loan.findMany({ where: { memberId, status: "active" } });
      return rows.map(toLoan);
    },

    /** Throws `BOOK_ALREADY_LOANED` if the Book already has an active Loan (unique index). */
    add: async (loan: Loan): Promise<Loan> => {
      try {
        const row = await db.client().loan.create({
          data: {
            id: loan.id,
            bookId: loan.bookId,
            memberId: loan.memberId,
            status: loan.status,
            borrowedAt: toDate(loan.borrowedAt),
            dueDate: toDate(loan.dueDate),
          },
        });
        return toLoan(row);
      } catch (error) {
        // Partial unique index `Loan_one_active_per_book`: another request got the Book first.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw new ConflictError("BOOK_ALREADY_LOANED", "Book already has an active loan", {
            cause: error,
          });
        }
        throw error;
      }
    },

    findById: async (id: string): Promise<Loan | null> => {
      const row = await db.client().loan.findUnique({ where: { id } });
      return row && toLoan(row);
    },

    search: async ({ memberId, status }: LoanFilter): Promise<Loan[]> => {
      const rows = await db.client().loan.findMany({
        where: {
          ...(memberId !== undefined && { memberId }),
          ...(status !== undefined && { status }),
        },
        orderBy: [{ borrowedAt: "asc" }, { id: "asc" }],
      });
      return rows.map(toLoan);
    },

    /**
     * Stores a Loan the domain just gave back (`giveBack`), only if it is still `active` in the
     * database. Throws `LOAN_ALREADY_RETURNED` if a concurrent request returned it first.
     */
    markReturned: async (loan: Loan): Promise<Loan> => {
      // Conditional update: of two concurrent returns, only one finds the Loan still `active`.
      const { count } = await db.client().loan.updateMany({
        where: { id: loan.id, status: "active" },
        data: { status: "returned" },
      });
      if (count === 0) {
        throw new ConflictError("LOAN_ALREADY_RETURNED", `Loan ${loan.id} is already returned`);
      }
      return loan;
    },
  };
};

export type LoanRepository = ReturnType<typeof createLoanRepository>;
