import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAppContext } from "../../server/context";
import { inventoryInputSchema } from "./schema";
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
  .validator(inventoryItemID.extend(inventoryInputSchema.shape))
  .handler(async ({ data }) => {
    const { inventoryItemID: id, ...input } = data;
    return updateInventoryItem(await getAppContext(), id, input);
  });

export const removeInventoryItem = createServerFn({ method: "POST" })
  .validator(inventoryItemID)
  .handler(async ({ data }) => {
    await deleteInventoryItem(await getAppContext(), data.inventoryItemID);
    return { deleted: true, inventory_item_id: data.inventoryItemID };
  });
