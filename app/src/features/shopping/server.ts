import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAppContext } from "../../server/context";
import {
  checkShoppingListItem,
  createShoppingList,
  createShoppingListItem,
  deleteShoppingList,
  deleteShoppingListItem,
  getShoppingList,
  getShoppingListItem,
  listShoppingLists,
  updateShoppingList,
  updateShoppingListItem,
} from "./service";

const shoppingListID = z.object({ shoppingListID: z.number().int().positive() });
const shoppingListItemID = z.object({ shoppingListItemID: z.number().int().positive() });
const shoppingListInput = z.object({ name: z.string() });
const shoppingListItemInput = z.object({
  shopping_list_id: z.number().int().positive(),
  product_id: z.number().int().positive(),
  quantity_value: z.number().nonnegative(),
  unit_code: z.string(),
  note: z.string().nullable(),
});
const shoppingListItemUpdateInput = z.object({
  shopping_list_id: z.number().int().positive().optional(),
  product_id: z.number().int().positive(),
  quantity_value: z.number().nonnegative(),
  unit_code: z.string(),
  note: z.string().nullable(),
});
const shoppingInventoryInput = z.object({
  quantity_value: z.number().nonnegative(),
  unit_code: z.string(),
  expiration_date: z.string().nullable().default(null),
  note: z.string().nullable().default(null),
});

export const getShoppingLists = createServerFn({ method: "GET" }).handler(async () => {
  return listShoppingLists(await getAppContext());
});

export const getShoppingListByID = createServerFn({ method: "GET" })
  .validator(shoppingListID)
  .handler(async ({ data }) => getShoppingList(await getAppContext(), data.shoppingListID));

export const addShoppingList = createServerFn({ method: "POST" })
  .validator(shoppingListInput)
  .handler(async ({ data }) => createShoppingList(await getAppContext(), data));

export const editShoppingList = createServerFn({ method: "POST" })
  .validator(shoppingListID.extend(shoppingListInput.shape))
  .handler(async ({ data }) => {
    const { shoppingListID: id, ...input } = data;
    return updateShoppingList(await getAppContext(), id, input);
  });

export const removeShoppingList = createServerFn({ method: "POST" })
  .validator(shoppingListID)
  .handler(async ({ data }) => {
    await deleteShoppingList(await getAppContext(), data.shoppingListID);
    return { deleted: true, shopping_list_id: data.shoppingListID };
  });

export const getShoppingListItemByID = createServerFn({ method: "GET" })
  .validator(shoppingListItemID)
  .handler(async ({ data }) => getShoppingListItem(await getAppContext(), data.shoppingListItemID));

export const addShoppingListItem = createServerFn({ method: "POST" })
  .validator(shoppingListItemInput)
  .handler(async ({ data }) => {
    const { shopping_list_id: listID, ...input } = data;
    return createShoppingListItem(await getAppContext(), listID, input);
  });

export const editShoppingListItem = createServerFn({ method: "POST" })
  .validator(shoppingListItemID.extend(shoppingListItemUpdateInput.shape))
  .handler(async ({ data }) => {
    const { shoppingListItemID: id, ...input } = data;
    return updateShoppingListItem(await getAppContext(), id, input);
  });

export const removeShoppingListItem = createServerFn({ method: "POST" })
  .validator(shoppingListItemID)
  .handler(async ({ data }) => {
    await deleteShoppingListItem(await getAppContext(), data.shoppingListItemID);
    return { deleted: true, shopping_list_item_id: data.shoppingListItemID };
  });

export const checkShoppingListItemByID = createServerFn({ method: "POST" })
  .validator(
    shoppingListItemID.extend({
      checked: z.boolean().default(true),
      inventory: shoppingInventoryInput.nullable().default(null),
    }),
  )
  .handler(async ({ data }) => {
    const { shoppingListItemID: id, checked, inventory } = data;
    return checkShoppingListItem(await getAppContext(), id, { checked, inventory });
  });
