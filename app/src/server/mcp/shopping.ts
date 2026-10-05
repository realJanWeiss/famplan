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
  shoppingListItemsCreateSchema,
  shoppingListItemInputSchema,
  type ShoppingListItemUpdateInput,
} from "../../features/shopping/schema";
import {
  putAwayShoppingItems,
  listTransferReceipts,
  checkShoppingListItem,
  createShoppingList,
  createShoppingListItem,
  createShoppingListItems,
  deleteShoppingList,
  deleteShoppingListItem,
  getShoppingList,
  getShoppingListItem,
  listShoppingListItems,
  listShoppingLists,
  updateShoppingList,
  updateShoppingListItem,
} from "../../features/shopping/service";
import type { SessionContext } from "../context";
import {
  additiveAnnotations,
  mutationAnnotations,
  readOnlyAnnotations,
  registerHouseholdTool,
  toolResult,
} from "./shared";

const shoppingListID = z.object({ shopping_list_id: z.number().int().positive() });
const shoppingListItemID = z.object({ shopping_list_item_id: z.number().int().positive() });
export function registerShoppingTools(server: McpServer, context: SessionContext) {
  registerHouseholdTool(
    server,
    context,
    "create_shopping_list_items",
    {
      annotations: additiveAnnotations,
      description:
        "Add up to 50 product quantities to one household shopping list atomically. Prefer this over repeated create_shopping_list_item calls for a set of missing ingredients. Validate stock for the meal date before adding. Any invalid item rejects the entire batch. This adds new rows; repeating a successful request adds duplicates.",
      inputSchema: shoppingListItemsCreateSchema,
    },
    async (ctx, { shopping_list_id, items }) =>
      toolResult(await createShoppingListItems(ctx, shopping_list_id, items)),
  );
  registerHouseholdTool(
    server,
    context,
    "preview_grocery_list",
    {
      annotations: { ...additiveAnnotations, idempotentHint: true },
      description:
        "Preview Grocery shortfalls for up to 31 days of planned meals, scaling servings and compatible units. Optionally subtract inventory lasting through the range and include optional ingredients. Accounts for unchecked Grocery items; reports ingredients needing manual review. Return the preview to the user before applying.",
      inputSchema: groceryPreviewInputSchema,
    },
    async (ctx, input) => toolResult(await previewGroceries(ctx, input)),
  );
  registerHouseholdTool(
    server,
    context,
    "apply_grocery_list",
    {
      annotations: { ...additiveAnnotations, idempotentHint: true },
      description:
        "Add the reviewed grocery shortfall atomically. Pass the range, options and preview_token, plus a structured decision for every needs_review row: {row_key, action: skip|buy_required|manual, quantity?, unit_code?}. Changed previews or altered decisions conflict. Identical review retries return already_applied; concurrent requests never duplicate additions. Existing items are preserved.",
      inputSchema: groceryApplyInputSchema,
    },
    async (ctx, input) => toolResult(await applyGroceries(ctx, input)),
  );

  registerHouseholdTool(
    server,
    context,
    "put_away_shopping_items",
    {
      annotations: { ...mutationAnnotations, idempotentHint: true },
      description:
        "Atomically transfer reviewed checked shopping items into stock, once per source item. Supply actual bought quantities and expected revisions. Durable receipts prevent repeat transfers.",
      inputSchema: putAwayInputSchema,
    },
    async (ctx, input) => toolResult(await putAwayShoppingItems(ctx, input)),
  );
  registerHouseholdTool(
    server,
    context,
    "list_shopping_transfers",
    {
      annotations: readOnlyAnnotations,
      description: "List durable purchase receipts and exact stock links, including removed stock.",
    },
    async (ctx) => toolResult(await listTransferReceipts(ctx)),
  );

  registerHouseholdTool(
    server,
    context,
    "list_shopping_lists",
    {
      annotations: { ...additiveAnnotations, idempotentHint: true },
      description: "List shopping lists and their items in the specified household.",
    },
    async (ctx) => toolResult(await listShoppingLists(ctx)),
  );

  registerHouseholdTool(
    server,
    context,
    "get_shopping_list",
    {
      annotations: readOnlyAnnotations,
      description: "Get one shopping list and its items from the specified household.",
      inputSchema: shoppingListID,
    },
    async (ctx, { shopping_list_id }) => toolResult(await getShoppingList(ctx, shopping_list_id)),
  );

  registerHouseholdTool(
    server,
    context,
    "create_shopping_list",
    {
      annotations: additiveAnnotations,
      description: "Create a custom shopping list in the specified household.",
      inputSchema: shoppingListInputSchema,
    },
    async (ctx, { name }) => toolResult(await createShoppingList(ctx, { name })),
  );

  registerHouseholdTool(
    server,
    context,
    "update_shopping_list",
    {
      annotations: mutationAnnotations,
      description: "Rename a custom shopping list in the specified household.",
      inputSchema: shoppingListID.extend(shoppingListInputSchema.shape),
    },
    async (ctx, { shopping_list_id, name }) =>
      toolResult(await updateShoppingList(ctx, shopping_list_id, { name })),
  );

  registerHouseholdTool(
    server,
    context,
    "delete_shopping_list",
    {
      annotations: mutationAnnotations,
      description: "Delete a custom shopping list. The permanent Grocery list cannot be deleted.",
      inputSchema: shoppingListID,
    },
    async (ctx, { shopping_list_id }) => {
      await deleteShoppingList(ctx, shopping_list_id);
      return toolResult({ deleted: true, shopping_list_id });
    },
  );

  registerHouseholdTool(
    server,
    context,
    "list_shopping_list_items",
    {
      annotations: readOnlyAnnotations,
      description: "List the items in one shopping list in the specified household.",
      inputSchema: shoppingListID,
    },
    async (ctx, { shopping_list_id }) =>
      toolResult(await listShoppingListItems(ctx, shopping_list_id)),
  );

  registerHouseholdTool(
    server,
    context,
    "get_shopping_list_item",
    {
      annotations: readOnlyAnnotations,
      description: "Get one shopping list item from the specified household by ID.",
      inputSchema: shoppingListItemID,
    },
    async (ctx, { shopping_list_item_id }) =>
      toolResult(await getShoppingListItem(ctx, shopping_list_item_id)),
  );

  registerHouseholdTool(
    server,
    context,
    "create_shopping_list_item",
    {
      annotations: additiveAnnotations,
      description:
        "Add one product quantity to a household shopping list. For multiple ingredients prefer create_shopping_list_items.",
      inputSchema: shoppingListItemCreateSchema,
    },
    async (ctx, input) => {
      const { shopping_list_id: listID, ...itemInput } = input;
      return toolResult(await createShoppingListItem(ctx, listID, itemInput));
    },
  );

  registerHouseholdTool(
    server,
    context,
    "update_shopping_list_item",
    {
      annotations: mutationAnnotations,
      description: "Update a shopping item, optionally moving it to another household list.",
      inputSchema: shoppingListItemID.extend({
        ...shoppingListItemInputSchema.partial().shape,
        shopping_list_id: z.number().int().positive().optional(),
      }),
    },
    async (ctx, input) => {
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

  registerHouseholdTool(
    server,
    context,
    "delete_shopping_list_item",
    {
      annotations: mutationAnnotations,
      description: "Remove a shopping item from the specified household.",
      inputSchema: shoppingListItemID,
    },
    async (ctx, { shopping_list_item_id }) => {
      await deleteShoppingListItem(ctx, shopping_list_item_id);
      return toolResult({ deleted: true, shopping_list_item_id });
    },
  );

  registerHouseholdTool(
    server,
    context,
    "check_shopping_list_item",
    {
      annotations: mutationAnnotations,
      description:
        "Check or uncheck a shopping item. Checking may atomically add the product to inventory.",
      inputSchema: shoppingListItemID.extend(checkShoppingListItemInputSchema.shape),
    },
    async (ctx, { shopping_list_item_id, ...input }) =>
      toolResult(await checkShoppingListItem(ctx, shopping_list_item_id, input)),
  );
}
