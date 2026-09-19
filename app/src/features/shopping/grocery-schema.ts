import { z } from "zod";

export const groceryPreviewInputSchema = z.object({
  from_date: z.string(),
  to_date: z.string(),
  subtract_inventory: z.boolean().default(true),
  include_optional: z.boolean().default(false),
});

export const groceryDecisionSchema = z.discriminatedUnion("action", [
  z.object({ row_key: z.string(), action: z.literal("skip") }),
  z.object({ row_key: z.string(), action: z.literal("buy_required") }),
  z.object({
    row_key: z.string(),
    action: z.literal("manual"),
    quantity: z.number().positive().finite(),
    unit_code: z.string().min(1),
  }),
]);
export type GroceryDecision = z.infer<typeof groceryDecisionSchema>;

export const groceryApplyInputSchema = groceryPreviewInputSchema.extend({
  preview_token: z.string().regex(/^[a-f0-9]{64}$/),
  decisions: z.array(groceryDecisionSchema).max(100).default([]),
});

export type GroceryPreviewInput = z.input<typeof groceryPreviewInputSchema>;
export type GroceryApplyInput = z.input<typeof groceryApplyInputSchema>;
