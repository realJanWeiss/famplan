import {
  groceryApplyInputSchema,
  groceryPreviewInputSchema,
} from "../../features/shopping/grocery-schema";
import { applyGroceries, previewGroceries } from "../../features/shopping/grocery-service";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  putAwayInputSchema,
  checkShoppingListItemInputSchema,
  shoppingListInputSchema,
  shoppingListItemCreateSchema,
  shoppingListItemInputSchema,
  type ShoppingListItemUpdateInput,
} from "../../features/shopping/schema";
import {
  putAwayShoppingItems,
  listTransferReceipts,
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
} from "../../features/shopping/service";
import type { AppContext } from "../context";
import { registerTool, toolResult } from "./shared";

const shoppingListID = z.object({ shopping_list_id: z.number().int().positive() });
const shoppingListItemID = z.object({ shopping_list_item_id: z.number().int().positive() });
export function registerShoppingTools(server: McpServer, ctx: AppContext) {
  registerTool(
    server,
    "preview_grocery_list",
    {
      description:
        "Preview Grocery shortfalls for up to 31 days of planned meals, scaling servings and compatible units. Optionally subtract inventory lasting through the range and include optional ingredients. Accounts for unchecked Grocery items; reports ingredients needing manual review. Return the preview to the user before applying.",
      inputSchema: groceryPreviewInputSchema,
    },
    async (input) => toolResult(await previewGroceries(ctx, input)),
  );
  registerTool(
    server,
    "apply_grocery_list",
    {
      description:
        "Add the reviewed grocery shortfall atomically. Pass the range, options and preview_token, plus a structured decision for every needs_review row: {row_key, action: skip|buy_required|manual, quantity?, unit_code?}. Changed previews or altered decisions conflict. Identical review retries return already_applied; concurrent requests never duplicate additions. Existing items are preserved.",
      inputSchema: groceryApplyInputSchema,
    },
    async (input) => toolResult(await applyGroceries(ctx, input)),
  );

  registerTool(
    server,
    "put_away_shopping_items",
    {
      description:
        "Atomically transfer reviewed checked shopping items into stock, once per source item. Supply actual bought quantities and expected revisions. Durable receipts prevent repeat transfers.",
      inputSchema: putAwayInputSchema,
    },
    async (input) => toolResult(await putAwayShoppingItems(ctx, input)),
  );
  registerTool(
    server,
    "list_shopping_transfers",
    {
      description: "List durable purchase receipts and exact stock links, including removed stock.",
    },
    async () => toolResult(await listTransferReceipts(ctx)),
  );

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
      inputSchema: shoppingListInputSchema,
    },
    async ({ name }) => toolResult(await createShoppingList(ctx, { name })),
  );

  registerTool(
    server,
    "update_shopping_list",
    {
      description: "Rename a custom shopping list in the authenticated household.",
      inputSchema: shoppingListID.extend(shoppingListInputSchema.shape),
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
      inputSchema: shoppingListItemCreateSchema,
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
        ...shoppingListItemInputSchema.partial().shape,
        shopping_list_id: z.number().int().positive().optional(),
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
      inputSchema: shoppingListItemID.extend(checkShoppingListItemInputSchema.shape),
    },
    async ({ shopping_list_item_id, ...input }) =>
      toolResult(await checkShoppingListItem(ctx, shopping_list_item_id, input)),
  );
}
