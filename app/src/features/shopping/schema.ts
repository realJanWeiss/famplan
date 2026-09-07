import { z } from "zod";

export const shoppingListInputSchema = z.object({ name: z.string() });

export const shoppingListItemInputSchema = z.object({
  product_id: z.number().int().positive(),
  quantity_value: z.number().nonnegative(),
  unit_code: z.string(),
  note: z.string().nullable().default(null),
});

export const shoppingListItemCreateSchema = shoppingListItemInputSchema.extend({
  shopping_list_id: z.number().int().positive(),
});

export const shoppingListItemUpdateSchema = shoppingListItemInputSchema.extend({
  shopping_list_id: z.number().int().positive().optional(),
});

export const shoppingInventoryInputSchema = z.object({
  quantity_value: z.number().nonnegative(),
  unit_code: z.string(),
  expiration_date: z.string().nullable().default(null),
  note: z.string().nullable().default(null),
});

export const checkShoppingListItemInputSchema = z.object({
  checked: z.boolean().default(true),
  inventory: shoppingInventoryInputSchema.nullable().default(null),
});

export type ShoppingListInput = z.infer<typeof shoppingListInputSchema>;
export type ShoppingListItemInput = z.infer<typeof shoppingListItemInputSchema>;
export type ShoppingListItemUpdateInput = z.infer<typeof shoppingListItemUpdateSchema>;
export type ShoppingInventoryInput = z.input<typeof shoppingInventoryInputSchema>;
export type CheckShoppingListItemInput = z.input<typeof checkShoppingListItemInputSchema>;
