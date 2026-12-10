import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";

import { errorResponse } from "../../../platform/http/errorSchemas.js";
import type { Clock } from "../../../shared/clock.js";
import type { LendingUseCases } from "../application/lendingUseCases.js";
import { presentLoan } from "./presenters.js";
import {
  LoanListResponseSchema,
  LoanParamsSchema,
  LoanQuerySchema,
  LoanResponseSchema,
  NewLoanSchema,
} from "./schemas.js";

export const loanRoutes = ({
  useCases,
  clock,
}: {
  useCases: LendingUseCases;
  clock: Clock;
}): FastifyPluginAsync => {
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>();

    app.post(
      "/",
      {
        schema: {
          tags: ["Loans"],
          summary: "Borrow a Book",
          description:
            "A Member borrows a Book. The Loan is `active` and its `dueDate` is 14 days after `borrowedAt`. A Book has at most one `active` Loan; a Member has at most 3 `active` Loans (returned ones do not count) and cannot borrow while any of their active Loans is Overdue. One active Loan per Book and the Member limit hold under concurrent requests; the check that the Book is not Retired does not.",
          body: NewLoanSchema,
          response: {
            201: LoanResponseSchema,
            400: errorResponse("VALIDATION_ERROR"),
            404: errorResponse("BOOK_NOT_FOUND"),
            409: errorResponse(
              "BOOK_RETIRED",
              "BOOK_ALREADY_LOANED",
              "LOAN_LIMIT_REACHED",
              "MEMBER_HAS_OVERDUE_LOANS",
            ),
          },
        },
      },
      async (request, reply) => {
        const loan = await useCases.borrowBook(request.body);
        const result = presentLoan(loan, clock.now());
        return reply.code(201).send(result);
      },
    );

    app.post(
      "/:id/return",
      {
        schema: {
          tags: ["Loans"],
          summary: "Return a Loan",
          description:
            "The Loan moves from `active` to `returned`, with no way back. It can be returned even if its Book was Retired after it was borrowed.",
          params: LoanParamsSchema,
          response: {
            200: LoanResponseSchema,
            400: errorResponse("VALIDATION_ERROR"),
            404: errorResponse("LOAN_NOT_FOUND"),
            409: errorResponse("LOAN_ALREADY_RETURNED"),
          },
        },
      },
      async (request, reply) => {
        const loan = await useCases.returnLoan(request.params.id);
        const result = presentLoan(loan, clock.now());
        return reply.code(200).send(result);
      },
    );

    app.get(
      "/",
      {
        schema: {
          tags: ["Loans"],
          summary: "List Loans",
          description:
            "Filters combine with AND. Ordered by `borrowedAt`, then `id`. Not paginated yet: returns every matching row.",
          querystring: LoanQuerySchema,
          response: { 200: LoanListResponseSchema, 400: errorResponse("VALIDATION_ERROR") },
        },
      },
      async (request, reply) => {
        const { memberId, status } = request.query;
        const loans = await useCases.listLoans({
          ...(memberId !== undefined && { memberId }),
          ...(status !== undefined && { status }),
        });
        const now = clock.now();
        const result = loans.map((loan) => presentLoan(loan, now));
        return reply.code(200).send(result);
      },
    );

    app.get(
      "/:id",
      {
        schema: {
          tags: ["Loans"],
          summary: "View a Loan",
          params: LoanParamsSchema,
          response: {
            200: LoanResponseSchema,
            400: errorResponse("VALIDATION_ERROR"),
            404: errorResponse("LOAN_NOT_FOUND"),
          },
        },
      },
      async (request, reply) => {
        const loan = await useCases.getLoan(request.params.id);
        const result = presentLoan(loan, clock.now());
        return reply.code(200).send(result);
      },
    );
  };
};
