import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { inventoryInputSchema, type InventoryUpdateInput } from "../../features/inventory/schema";
import {
  createInventoryItem,
  deleteInventoryItem,
  getInventoryItem,
  listInventory,
  updateInventoryItem,
} from "../../features/inventory/service";
import type { SessionContext } from "../context";
import {
  additiveAnnotations,
  mutationAnnotations,
  readOnlyAnnotations,
  registerHouseholdTool,
  toolResult,
} from "./shared";

const inventoryItemID = z.object({ inventory_item_id: z.number().int().positive() });
export function registerInventoryTools(server: McpServer, context: SessionContext) {
  registerHouseholdTool(
    server,
    context,
    "list_inventory",
    {
      annotations: readOnlyAnnotations,
      description: "List inventory items in the specified household.",
    },
    async (ctx) => toolResult(await listInventory(ctx)),
  );

  registerHouseholdTool(
    server,
    context,
    "get_inventory_item",
    {
      annotations: readOnlyAnnotations,
      description: "Get one inventory item from the specified household by ID.",
      inputSchema: inventoryItemID,
    },
    async (ctx, { inventory_item_id }) =>
      toolResult(await getInventoryItem(ctx, inventory_item_id)),
  );

  registerHouseholdTool(
    server,
    context,
    "create_inventory_item",
    {
      annotations: additiveAnnotations,
      description: "Add a product quantity to the specified household inventory.",
      inputSchema: inventoryInputSchema,
    },
    async (ctx, input) => toolResult(await createInventoryItem(ctx, input)),
  );

  registerHouseholdTool(
    server,
    context,
    "update_inventory_item",
    {
      annotations: mutationAnnotations,
      description: "Update an inventory item's product, quantity, unit, expiry, or note.",
      inputSchema: inventoryItemID.extend({
        product_id: z.number().int().positive().optional(),
        quantity_value: z.number().nonnegative().optional(),
        unit_code: z.string().optional(),
        expiration_date: z.string().nullable().optional(),
        note: z.string().nullable().optional(),
        expected_revision: z.number().int().positive().optional(),
      }),
    },
    async (ctx, input) => {
      const current = await getInventoryItem(ctx, input.inventory_item_id);
      const updatedInput: InventoryUpdateInput = {
        product_id: input.product_id ?? current.product_id,
        quantity_value: input.quantity_value ?? current.quantity_value,
        unit_code: input.unit_code ?? current.unit_code,
        expiration_date:
          input.expiration_date === undefined ? current.expiration_date : input.expiration_date,
        note: input.note === undefined ? current.note : input.note,
        expected_revision: input.expected_revision,
      };
      return toolResult(await updateInventoryItem(ctx, current.id, updatedInput));
    },
  );

  registerHouseholdTool(
    server,
    context,
    "delete_inventory_item",
    {
      annotations: mutationAnnotations,
      description: "Remove an inventory item from the specified household.",
      inputSchema: inventoryItemID,
    },
    async (ctx, { inventory_item_id }) => {
      await deleteInventoryItem(ctx, inventory_item_id);
      return toolResult({ deleted: true, inventory_item_id });
    },
  );
}
