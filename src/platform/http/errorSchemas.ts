import { z } from "zod";

export const VALIDATION_LOCATIONS = ["body", "params", "querystring", "headers"] as const;

export const ErrorDetailSchema = z.object({
  in: z.enum(VALIDATION_LOCATIONS).describe("Where the invalid value was sent."),
  path: z
    .string()
    .describe("Dotted field path; empty when the whole `in` value is invalid (e.g. a body array)."),
  message: z.string(),
});

/** The only error body the API sends: every handler and route documents this shape. */
export const ErrorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(ErrorDetailSchema).optional().describe("Only on `VALIDATION_ERROR`."),
    traceId: z.string(),
  }),
});

export type ErrorDetail = z.infer<typeof ErrorDetailSchema>;
export type ErrorBody = z.infer<typeof ErrorBodySchema>;

/**
 * The error envelope documented with the `code`s a route can return: `@fastify/swagger` uses the
 * schema `description` as the response description.
 */
export const errorResponse = (...codes: [string, ...string[]]) =>
  ErrorBodySchema.describe(`Error \`code\`: ${codes.join(", ")}.`);
