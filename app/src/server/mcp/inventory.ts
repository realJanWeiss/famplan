import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  createInventoryItem,
  deleteInventoryItem,
  getInventoryItem,
  listInventory,
  updateInventoryItem,
  type InventoryInput,
} from "../../features/inventory/service";
import type { AppContext } from "../context";
import { registerTool, toolResult } from "./shared";

const inventoryItemID = z.object({ inventory_item_id: z.number().int().positive() });
const inventoryCreateInput = z.object({
  product_id: z.number().int().positive(),
  quantity_value: z.number().nonnegative(),
  unit_code: z.string(),
  expiration_date: z.string().nullable().default(null),
  note: z.string().nullable().default(null),
  source_shopping_item_id: z.number().int().positive().nullable().default(null),
});

export function registerInventoryTools(server: McpServer, ctx: AppContext) {
  registerTool(
    server,
    "list_inventory",
    { description: "List inventory items in the authenticated household." },
    async () => toolResult(await listInventory(ctx)),
  );

  registerTool(
    server,
    "get_inventory_item",
    {
      description: "Get one inventory item from the authenticated household by ID.",
      inputSchema: inventoryItemID,
    },
    async ({ inventory_item_id }) => toolResult(await getInventoryItem(ctx, inventory_item_id)),
  );

  registerTool(
    server,
    "create_inventory_item",
    {
      description: "Add a product quantity to the authenticated household inventory.",
      inputSchema: inventoryCreateInput,
    },
    async (input) => toolResult(await createInventoryItem(ctx, input)),
  );

  registerTool(
    server,
    "update_inventory_item",
    {
      description: "Update an inventory item's product, quantity, unit, expiry, or note.",
      inputSchema: inventoryItemID.extend({
        product_id: z.number().int().positive().optional(),
        quantity_value: z.number().nonnegative().optional(),
        unit_code: z.string().optional(),
        expiration_date: z.string().nullable().optional(),
        note: z.string().nullable().optional(),
        source_shopping_item_id: z.number().int().positive().nullable().optional(),
      }),
    },
    async (input) => {
      const current = await getInventoryItem(ctx, input.inventory_item_id);
      const updatedInput: InventoryInput = {
        product_id: input.product_id ?? current.product_id,
        quantity_value: input.quantity_value ?? current.quantity_value,
        unit_code: input.unit_code ?? current.unit_code,
        expiration_date:
          input.expiration_date === undefined ? current.expiration_date : input.expiration_date,
        note: input.note === undefined ? current.note : input.note,
        source_shopping_item_id:
          input.source_shopping_item_id === undefined
            ? current.source_shopping_item_id
            : input.source_shopping_item_id,
      };
      return toolResult(await updateInventoryItem(ctx, current.id, updatedInput));
    },
  );

  registerTool(
    server,
    "delete_inventory_item",
    {
      description: "Remove an inventory item from the authenticated household.",
      inputSchema: inventoryItemID,
    },
    async ({ inventory_item_id }) => {
      await deleteInventoryItem(ctx, inventory_item_id);
      return toolResult({ deleted: true, inventory_item_id });
    },
  );
}
