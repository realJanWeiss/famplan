import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAppContext } from "../../server/context";
import {
  createInventoryItem,
  deleteInventoryItem,
  getInventoryItem,
  listInventory,
  updateInventoryItem,
} from "./service";

const inventoryItemID = z.object({ inventoryItemID: z.number().int().positive() });
const inventoryInput = z.object({
  product_id: z.number().int().positive(),
  quantity_value: z.number().nonnegative(),
  unit_code: z.string(),
  expiration_date: z.string().nullable().default(null),
  note: z.string().nullable().default(null),
  source_shopping_item_id: z.number().int().positive().nullable().default(null),
});

export const getInventory = createServerFn({ method: "GET" }).handler(async () => {
  return listInventory(await getAppContext());
});

export const getInventoryItemByID = createServerFn({ method: "GET" })
  .validator(inventoryItemID)
  .handler(async ({ data }) => getInventoryItem(await getAppContext(), data.inventoryItemID));

export const addInventoryItem = createServerFn({ method: "POST" })
  .validator(inventoryInput)
  .handler(async ({ data }) => createInventoryItem(await getAppContext(), data));

export const editInventoryItem = createServerFn({ method: "POST" })
  .validator(inventoryItemID.extend(inventoryInput.shape))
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
