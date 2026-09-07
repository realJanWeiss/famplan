import { z } from "zod";

export const productInputSchema = z.object({
  name: z.string(),
  default_unit_code: z.string().nullable().default(null),
});

export type ProductInput = z.infer<typeof productInputSchema>;
