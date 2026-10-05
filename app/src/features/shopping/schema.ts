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

export const shoppingListItemsCreateSchema = z.object({
  shopping_list_id: z.number().int().positive(),
  items: z.array(shoppingListItemInputSchema).min(1).max(50),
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
  expected_revision: z.number().int().nonnegative().optional(),
  expected_user_id: z.string().optional(),
  expected_household_id: z.number().int().positive().optional(),
  expected_list_id: z.number().int().positive().optional(),
  inventory: shoppingInventoryInputSchema.nullable().default(null),
});

export type ShoppingListInput = z.infer<typeof shoppingListInputSchema>;
export type ShoppingListItemInput = z.infer<typeof shoppingListItemInputSchema>;
export type ShoppingListItemUpdateInput = z.infer<typeof shoppingListItemUpdateSchema>;
export type ShoppingInventoryInput = z.input<typeof shoppingInventoryInputSchema>;
export type CheckShoppingListItemInput = z.input<typeof checkShoppingListItemInputSchema>;

export const putAwayInputSchema = z.object({
  items: z
    .array(
      shoppingInventoryInputSchema.extend({
        shopping_list_item_id: z.number().int().positive(),
        expected_revision: z.number().int().nonnegative().optional(),
      }),
    )
    .min(1)
    .max(100),
});
export type PutAwayInput = z.input<typeof putAwayInputSchema>;
