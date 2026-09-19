import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAppContext } from "../../server/context";
import { buyAgainInputSchema, inventoryInputSchema, inventoryUpdateInputSchema } from "./schema";
import { createShoppingListItem, listShoppingLists } from "../shopping/service";
import {
  createInventoryItem,
  deleteInventoryItem,
  getInventoryItem,
  listInventory,
  updateInventoryItem,
} from "./service";

const inventoryItemID = z.object({ inventoryItemID: z.number().int().positive() });
export const getInventory = createServerFn({ method: "GET" }).handler(async () => {
  return listInventory(await getAppContext());
});

export const getInventoryItemByID = createServerFn({ method: "GET" })
  .validator(inventoryItemID)
  .handler(async ({ data }) => getInventoryItem(await getAppContext(), data.inventoryItemID));

export const addInventoryItem = createServerFn({ method: "POST" })
  .validator(inventoryInputSchema)
  .handler(async ({ data }) => createInventoryItem(await getAppContext(), data));

export const editInventoryItem = createServerFn({ method: "POST" })
  .validator(inventoryItemID.extend(inventoryUpdateInputSchema.shape))
  .handler(async ({ data }) => {
    const { inventoryItemID: id, ...input } = data;
    return updateInventoryItem(await getAppContext(), id, input);
  });

export const buyInventoryAgain = createServerFn({ method: "POST" })
  .validator(buyAgainInputSchema)
  .handler(async ({ data }) => {
    const ctx = await getAppContext();
    const { lists } = await listShoppingLists(ctx);
    const grocery = lists.find((list) => list.system_key === "grocery");
    if (!grocery) throw new Error("Grocery list is unavailable");
    const existing = grocery.items.find(
      (item) =>
        item.checked_at === null &&
        item.product_id === data.product_id &&
        item.unit_code === data.unit_code.trim().toLowerCase(),
    );
    if (existing) return { item: existing, created: false };
    const item = await createShoppingListItem(ctx, grocery.id, data);
    return { item, created: true };
  });

export const removeInventoryItem = createServerFn({ method: "POST" })
  .validator(inventoryItemID)
  .handler(async ({ data }) => {
    await deleteInventoryItem(await getAppContext(), data.inventoryItemID);
    return { deleted: true, inventory_item_id: data.inventoryItemID };
  });
