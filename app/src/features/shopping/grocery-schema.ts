import { z } from "zod";

export const groceryPreviewInputSchema = z.object({
  from_date: z.string(),
  to_date: z.string(),
  subtract_inventory: z.boolean().default(true),
  include_optional: z.boolean().default(false),
});

export const groceryApplyInputSchema = groceryPreviewInputSchema.extend({
  preview_token: z.string().regex(/^[a-f0-9]{64}$/),
});

export type GroceryPreviewInput = z.input<typeof groceryPreviewInputSchema>;
export type GroceryApplyInput = z.input<typeof groceryApplyInputSchema>;
