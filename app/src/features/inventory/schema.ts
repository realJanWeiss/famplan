import { z } from "zod";

export const inventoryInputSchema = z.object({
  product_id: z.number().int().positive(),
  quantity_value: z.number().nonnegative(),
  unit_code: z.string(),
  expiration_date: z.string().nullable().default(null),
  note: z.string().nullable().default(null),
});

export type InventoryInput = z.infer<typeof inventoryInputSchema>;
