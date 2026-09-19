import { z } from "zod";

export const inventoryInputSchema = z.object({
  product_id: z.number().int().positive(),
  quantity_value: z.number().nonnegative(),
  unit_code: z.string(),
  expiration_date: z.string().nullable().default(null),
  note: z.string().nullable().default(null),
});

export const inventoryUpdateInputSchema = inventoryInputSchema.extend({
  expected_revision: z.number().int().positive().optional(),
});

export const buyAgainInputSchema = z.object({
  product_id: z.number().int().positive(),
  quantity_value: z.number().positive(),
  unit_code: z.string(),
  note: z.string().nullable().default(null),
});

export type InventoryInput = z.infer<typeof inventoryInputSchema>;
export type InventoryUpdateInput = z.infer<typeof inventoryUpdateInputSchema>;
