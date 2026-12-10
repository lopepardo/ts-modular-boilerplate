import { z } from "zod";

/** Request body for registering a book. */
export const NewBookSchema = z.object({
  title: z.string().trim().min(1).max(200),
  author: z.string().trim().min(1).max(200),
  isbn: z.string().trim().min(1).max(32),
});

export const BookParamsSchema = z.object({ id: z.uuid() });

/** Optional search criteria for listing books; `retired` arrives as the text "true" or "false". */
export const BookQuerySchema = z.object({
  title: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe("Part of the title, case-insensitive."),
  author: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe("Part of the author, case-insensitive."),
  isbn: z.string().trim().min(1).max(32).optional().describe("Exactly this ISBN."),
  retired: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional()
    .describe("`true` for Retired Books only, `false` for the others."),
});

/** Response contract for a book: the only shape that leaves the API. */
export const BookResponseSchema = z.object({
  id: z.string(),
  title: z.string(),
  author: z.string(),
  isbn: z.string(),
  retired: z.boolean(),
});

export const BookListResponseSchema = z.array(BookResponseSchema);
