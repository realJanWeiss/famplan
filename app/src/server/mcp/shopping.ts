import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  checkShoppingListItem,
  createShoppingList,
  createShoppingListItem,
  deleteShoppingList,
  deleteShoppingListItem,
  getShoppingList,
  getShoppingListItem,
  listShoppingListItems,
  listShoppingLists,
  updateShoppingList,
  updateShoppingListItem,
  type ShoppingListItemUpdateInput,
} from "../../features/shopping/service";
import type { AppContext } from "../context";
import { registerTool, toolResult } from "./shared";

const shoppingListID = z.object({ shopping_list_id: z.number().int().positive() });
const shoppingListItemID = z.object({ shopping_list_item_id: z.number().int().positive() });
const shoppingListInput = z.object({ name: z.string() });
const shoppingListItemInput = z.object({
  shopping_list_id: z.number().int().positive(),
  product_id: z.number().int().positive(),
  quantity_value: z.number().nonnegative(),
  unit_code: z.string(),
  note: z.string().nullable().default(null),
});
const shoppingInventoryInput = z.object({
  quantity_value: z.number().nonnegative(),
  unit_code: z.string(),
  expiration_date: z.string().nullable().default(null),
  note: z.string().nullable().default(null),
});

export function registerShoppingTools(server: McpServer, ctx: AppContext) {
  registerTool(
    server,
    "list_shopping_lists",
    { description: "List shopping lists and their items in the authenticated household." },
    async () => toolResult(await listShoppingLists(ctx)),
  );

  registerTool(
    server,
    "get_shopping_list",
    {
      description: "Get one shopping list and its items from the authenticated household.",
      inputSchema: shoppingListID,
    },
    async ({ shopping_list_id }) => toolResult(await getShoppingList(ctx, shopping_list_id)),
  );

  registerTool(
    server,
    "create_shopping_list",
    {
      description: "Create a custom shopping list in the authenticated household.",
      inputSchema: shoppingListInput,
    },
    async ({ name }) => toolResult(await createShoppingList(ctx, { name })),
  );

  registerTool(
    server,
    "update_shopping_list",
    {
      description: "Rename a custom shopping list in the authenticated household.",
      inputSchema: shoppingListID.extend(shoppingListInput.shape),
    },
    async ({ shopping_list_id, name }) =>
      toolResult(await updateShoppingList(ctx, shopping_list_id, { name })),
  );

  registerTool(
    server,
    "delete_shopping_list",
    {
      description: "Delete a custom shopping list. The permanent Grocery list cannot be deleted.",
      inputSchema: shoppingListID,
    },
    async ({ shopping_list_id }) => {
      await deleteShoppingList(ctx, shopping_list_id);
      return toolResult({ deleted: true, shopping_list_id });
    },
  );

  registerTool(
    server,
    "list_shopping_list_items",
    {
      description: "List the items in one shopping list in the authenticated household.",
      inputSchema: shoppingListID,
    },
    async ({ shopping_list_id }) => toolResult(await listShoppingListItems(ctx, shopping_list_id)),
  );

  registerTool(
    server,
    "get_shopping_list_item",
    {
      description: "Get one shopping list item from the authenticated household by ID.",
      inputSchema: shoppingListItemID,
    },
    async ({ shopping_list_item_id }) =>
      toolResult(await getShoppingListItem(ctx, shopping_list_item_id)),
  );

  registerTool(
    server,
    "create_shopping_list_item",
    {
      description: "Add a product quantity to an authenticated household shopping list.",
      inputSchema: shoppingListItemInput,
    },
    async (input) => {
      const { shopping_list_id: listID, ...itemInput } = input;
      return toolResult(await createShoppingListItem(ctx, listID, itemInput));
    },
  );

  registerTool(
    server,
    "update_shopping_list_item",
    {
      description: "Update a shopping item, optionally moving it to another household list.",
      inputSchema: shoppingListItemID.extend({
        shopping_list_id: z.number().int().positive().optional(),
        product_id: z.number().int().positive().optional(),
        quantity_value: z.number().nonnegative().optional(),
        unit_code: z.string().optional(),
        note: z.string().nullable().optional(),
      }),
    },
    async (input) => {
      const current = await getShoppingListItem(ctx, input.shopping_list_item_id);
      const updatedInput: ShoppingListItemUpdateInput = {
        shopping_list_id: input.shopping_list_id,
        product_id: input.product_id ?? current.product_id,
        quantity_value: input.quantity_value ?? current.quantity_value,
        unit_code: input.unit_code ?? current.unit_code,
        note: input.note === undefined ? current.note : input.note,
      };
      return toolResult(await updateShoppingListItem(ctx, current.id, updatedInput));
    },
  );

  registerTool(
    server,
    "delete_shopping_list_item",
    {
      description: "Remove a shopping item from the authenticated household.",
      inputSchema: shoppingListItemID,
    },
    async ({ shopping_list_item_id }) => {
      await deleteShoppingListItem(ctx, shopping_list_item_id);
      return toolResult({ deleted: true, shopping_list_item_id });
    },
  );

  registerTool(
    server,
    "check_shopping_list_item",
    {
      description:
        "Check or uncheck a shopping item. Checking may atomically add the product to inventory.",
      inputSchema: shoppingListItemID.extend({
        checked: z.boolean().default(true),
        inventory: shoppingInventoryInput.nullable().default(null),
      }),
    },
    async ({ shopping_list_item_id, checked, inventory }) =>
      toolResult(await checkShoppingListItem(ctx, shopping_list_item_id, { checked, inventory })),
  );
}
