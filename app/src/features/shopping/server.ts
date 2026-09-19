import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAppContext } from "../../server/context";
import {
  putAwayInputSchema,
  checkShoppingListItemInputSchema,
  shoppingListInputSchema,
  shoppingListItemCreateSchema,
  shoppingListItemUpdateSchema,
} from "./schema";
import {
  listTransferReceipts,
  putAwayShoppingItems,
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
export const getShoppingLists = createServerFn({ method: "GET" }).handler(async () => {
  return listShoppingLists(await getAppContext());
});

export const getShoppingListByID = createServerFn({ method: "GET" })
  .validator(shoppingListID)
  .handler(async ({ data }) => getShoppingList(await getAppContext(), data.shoppingListID));

export const addShoppingList = createServerFn({ method: "POST" })
  .validator(shoppingListInputSchema)
  .handler(async ({ data }) => createShoppingList(await getAppContext(), data));

export const editShoppingList = createServerFn({ method: "POST" })
  .validator(shoppingListID.extend(shoppingListInputSchema.shape))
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
  .validator(shoppingListItemCreateSchema)
  .handler(async ({ data }) => {
    const { shopping_list_id: listID, ...input } = data;
    return createShoppingListItem(await getAppContext(), listID, input);
  });

export const editShoppingListItem = createServerFn({ method: "POST" })
  .validator(shoppingListItemID.extend(shoppingListItemUpdateSchema.shape))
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
  .validator(shoppingListItemID.extend(checkShoppingListItemInputSchema.shape))
  .handler(async ({ data }) => {
    const { shoppingListItemID: id, ...input } = data;
    return checkShoppingListItem(await getAppContext(), id, input);
  });

export const getShoppingTransfers = createServerFn({ method: "GET" }).handler(async () =>
  listTransferReceipts(await getAppContext()),
);
export const putAwayShopping = createServerFn({ method: "POST" })
  .validator(putAwayInputSchema)
  .handler(async ({ data }) => putAwayShoppingItems(await getAppContext(), data));
