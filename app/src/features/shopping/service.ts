import { householdProductScope } from "../../server/catalog-context";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { AppError, type AppContext } from "../../server/context";
import {
  inventoryItems,
  shoppingTransferReceipts,
  products,
  shoppingListItems,
  shoppingLists,
  units,
} from "../../server/db/schema";
import { cleanName, iso } from "../../server/format";
import { normalizeOptionalIsoDate, normalizeOptionalText } from "../../server/validation";
import { formatAmount } from "../products/format-unit";
import type {
  PutAwayInput,
  CheckShoppingListItemInput,
  ShoppingInventoryInput,
  ShoppingListInput,
  ShoppingListItemInput,
  ShoppingListItemUpdateInput,
} from "./schema";

export const GROCERY_SYSTEM_KEY = "grocery" as const;
export const GROCERY_LIST_NAME = "Grocery" as const;

export type ShoppingListItem = {
  id: number;
  household_id: number;
  shopping_list_id: number;
  shopping_list_name: string;
  product_id: number;
  product_name: string;
  quantity_value: number;
  unit_code: string;
  unit_name: string;
  unit_symbol: string;
  formatted_amount: string;
  note: string | null;
  revision: number;
  transfer_inventory_item_id: number | null;
  transferred: boolean;
  checked_at: string | null;
  checked_by_member_id: number | null;
  created_at: string;
  updated_at: string;
};

export type ShoppingList = {
  id: number;
  household_id: number;
  name: string;
  system_key: typeof GROCERY_SYSTEM_KEY | null;
  created_at: string;
  updated_at: string;
  items: ShoppingListItem[];
};

export type CheckShoppingListItemResult = {
  item: ShoppingListItem;
  inventory_item_id: number | null;
};

function normalizeListName(value: string) {
  const name = cleanName(value);
  if (!name) throw new AppError("BAD_REQUEST", "shopping list name must not be empty");
  if (name.length > 100) throw new AppError("BAD_REQUEST", "shopping list name is too long");
  if (name.toLowerCase() === GROCERY_LIST_NAME.toLowerCase()) {
    throw new AppError("CONFLICT", "Grocery is the permanent shopping list");
  }
  return name;
}

function normalizeItemInput(input: ShoppingListItemInput) {
  if (!Number.isInteger(input.product_id) || input.product_id <= 0) {
    throw new AppError("BAD_REQUEST", "product not found");
  }
  if (!Number.isFinite(input.quantity_value) || input.quantity_value < 0) {
    throw new AppError("BAD_REQUEST", "shopping quantity must be zero or greater");
  }
  const unitCode = input.unit_code.trim().toLowerCase();
  if (!unitCode) throw new AppError("BAD_REQUEST", "shopping unit is required");

  return {
    product_id: input.product_id,
    quantity_value: input.quantity_value,
    unit_code: unitCode,
    note: normalizeOptionalText(input.note),
  };
}

function normalizeInventoryInput(input: ShoppingInventoryInput) {
  if (!Number.isFinite(input.quantity_value) || input.quantity_value < 0) {
    throw new AppError("BAD_REQUEST", "inventory quantity must be zero or greater");
  }
  const unitCode = input.unit_code.trim().toLowerCase();
  if (!unitCode) throw new AppError("BAD_REQUEST", "inventory unit is required");

  return {
    quantity_value: input.quantity_value,
    unit_code: unitCode,
    expiration_date: normalizeOptionalIsoDate(input.expiration_date, "expiration date"),
    note: normalizeOptionalText(input.note),
  };
}

function isUniqueConstraint(error: unknown) {
  return error instanceof Error && /unique constraint failed/i.test(error.message);
}

function isGroceryDeleteError(error: unknown) {
  return error instanceof Error && /grocery shopping list cannot be deleted/i.test(error.message);
}

async function validateProduct(ctx: AppContext, productID: number) {
  const rows = await ctx.db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.id, productID), householdProductScope(ctx)))
    .limit(1);
  if (!rows[0]) throw new AppError("BAD_REQUEST", "product not found");
}

async function validateUnit(ctx: AppContext, unitCode: string) {
  const rows = await ctx.db
    .select({ code: units.code })
    .from(units)
    .where(eq(units.code, unitCode))
    .limit(1);
  if (!rows[0]) throw new AppError("BAD_REQUEST", "unit not found");
}

function shoppingListSelect() {
  return {
    id: shoppingLists.id,
    householdId: shoppingLists.householdId,
    name: shoppingLists.name,
    systemKey: shoppingLists.systemKey,
    createdAt: shoppingLists.createdAt,
    updatedAt: shoppingLists.updatedAt,
  };
}

type ShoppingListRow = {
  id: number;
  householdId: number;
  name: string;
  systemKey: string | null;
  createdAt: Date | number | string;
  updatedAt: Date | number | string;
};

function shoppingListItemSelect() {
  return {
    id: shoppingListItems.id,
    householdId: shoppingLists.householdId,
    shoppingListId: shoppingListItems.shoppingListId,
    shoppingListName: shoppingLists.name,
    productId: shoppingListItems.productId,
    productName: products.name,
    quantityValue: shoppingListItems.quantityValue,
    unitCode: shoppingListItems.unitCode,
    unitName: units.name,
    unitSymbol: units.symbol,
    note: shoppingListItems.note,
    revision: shoppingListItems.revision,
    transferInventoryItemId: sql<
      number | null
    >`(SELECT inventory_item_id FROM shopping_transfer_receipts WHERE source_item_id = ${shoppingListItems.id})`,
    transferred: sql<number>`EXISTS(SELECT 1 FROM shopping_transfer_receipts WHERE source_item_id = ${shoppingListItems.id})`,
    checkedAt: shoppingListItems.checkedAt,
    checkedByMemberId: shoppingListItems.checkedByMemberId,
    createdAt: shoppingListItems.createdAt,
    updatedAt: shoppingListItems.updatedAt,
  };
}

type ShoppingListItemRow = {
  id: number;
  householdId: number;
  shoppingListId: number;
  shoppingListName: string;
  productId: number;
  productName: string;
  quantityValue: number;
  unitCode: string;
  unitName: string;
  unitSymbol: string;
  note: string | null;
  revision: number;
  transferInventoryItemId: number | null;
  transferred: number;
  checkedAt: Date | number | string | null;
  checkedByMemberId: number | null;
  createdAt: Date | number | string;
  updatedAt: Date | number | string;
};

function toPublicItem(row: ShoppingListItemRow): ShoppingListItem {
  return {
    id: row.id,
    household_id: row.householdId,
    shopping_list_id: row.shoppingListId,
    shopping_list_name: row.shoppingListName,
    product_id: row.productId,
    product_name: row.productName,
    quantity_value: row.quantityValue,
    unit_code: row.unitCode,
    unit_name: row.unitName,
    unit_symbol: row.unitSymbol,
    formatted_amount: formatAmount(row.quantityValue, row.unitSymbol),
    note: row.note,
    revision: row.revision,
    transfer_inventory_item_id: row.transferInventoryItemId,
    transferred: !!row.transferred,
    checked_at: iso(row.checkedAt),
    checked_by_member_id: row.checkedByMemberId,
    created_at: iso(row.createdAt)!,
    updated_at: iso(row.updatedAt)!,
  };
}

function toPublicList(row: ShoppingListRow, items: ShoppingListItem[] = []): ShoppingList {
  return {
    id: row.id,
    household_id: row.householdId,
    name: row.name,
    system_key: row.systemKey === GROCERY_SYSTEM_KEY ? GROCERY_SYSTEM_KEY : null,
    created_at: iso(row.createdAt)!,
    updated_at: iso(row.updatedAt)!,
    items,
  };
}

export async function ensureGroceryList(ctx: AppContext) {
  const existing = await ctx.db
    .select(shoppingListSelect())
    .from(shoppingLists)
    .where(
      and(
        eq(shoppingLists.householdId, ctx.identity.householdId),
        eq(shoppingLists.systemKey, GROCERY_SYSTEM_KEY),
      ),
    )
    .limit(1);
  if (existing[0]) return existing[0];

  try {
    await ctx.db
      .insert(shoppingLists)
      .values({
        householdId: ctx.identity.householdId,
        name: GROCERY_LIST_NAME,
        systemKey: GROCERY_SYSTEM_KEY,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoNothing({
        target: [shoppingLists.householdId, shoppingLists.systemKey],
      });
  } catch (error) {
    if (!isUniqueConstraint(error)) throw error;
  }

  const grocery = await ctx.db
    .select(shoppingListSelect())
    .from(shoppingLists)
    .where(
      and(
        eq(shoppingLists.householdId, ctx.identity.householdId),
        eq(shoppingLists.systemKey, GROCERY_SYSTEM_KEY),
      ),
    )
    .limit(1);
  if (!grocery[0]) throw new Error("grocery shopping list could not be created");
  return grocery[0];
}

async function loadShoppingListRow(ctx: AppContext, listID: number) {
  const rows = await ctx.db
    .select(shoppingListSelect())
    .from(shoppingLists)
    .where(
      and(eq(shoppingLists.id, listID), eq(shoppingLists.householdId, ctx.identity.householdId)),
    )
    .limit(1);
  const row = rows[0];
  if (!row) throw new AppError("NOT_FOUND", "shopping list not found");
  return row;
}

async function listItemsForList(ctx: AppContext, listID: number) {
  const rows = await ctx.db
    .select(shoppingListItemSelect())
    .from(shoppingListItems)
    .innerJoin(shoppingLists, eq(shoppingLists.id, shoppingListItems.shoppingListId))
    .innerJoin(products, eq(products.id, shoppingListItems.productId))
    .innerJoin(units, eq(units.code, shoppingListItems.unitCode))
    .where(
      and(
        eq(shoppingListItems.shoppingListId, listID),
        eq(shoppingLists.householdId, ctx.identity.householdId),
      ),
    )
    .orderBy(asc(shoppingListItems.id));
  return rows.map(toPublicItem);
}

async function loadShoppingList(ctx: AppContext, listID: number) {
  const row = await loadShoppingListRow(ctx, listID);
  return toPublicList(row, await listItemsForList(ctx, listID));
}

async function loadShoppingListItem(ctx: AppContext, itemID: number) {
  const rows = await ctx.db
    .select(shoppingListItemSelect())
    .from(shoppingListItems)
    .innerJoin(shoppingLists, eq(shoppingLists.id, shoppingListItems.shoppingListId))
    .innerJoin(products, eq(products.id, shoppingListItems.productId))
    .innerJoin(units, eq(units.code, shoppingListItems.unitCode))
    .where(
      and(
        eq(shoppingListItems.id, itemID),
        eq(shoppingLists.householdId, ctx.identity.householdId),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) throw new AppError("NOT_FOUND", "shopping list item not found");
  return toPublicItem(row);
}

export async function listShoppingLists(ctx: AppContext) {
  await ensureGroceryList(ctx);
  const rows = await ctx.db
    .select(shoppingListSelect())
    .from(shoppingLists)
    .where(eq(shoppingLists.householdId, ctx.identity.householdId))
    .orderBy(
      sql`CASE WHEN ${shoppingLists.systemKey} = ${GROCERY_SYSTEM_KEY} THEN 0 ELSE 1 END`,
      sql`lower(${shoppingLists.name})`,
      asc(shoppingLists.id),
    );
  return { lists: await Promise.all(rows.map((row) => loadShoppingList(ctx, row.id))) };
}

export async function getShoppingList(ctx: AppContext, listID: number) {
  return loadShoppingList(ctx, listID);
}

export async function listShoppingListItems(ctx: AppContext, listID: number) {
  await loadShoppingListRow(ctx, listID);
  return { items: await listItemsForList(ctx, listID) };
}

export async function createShoppingList(ctx: AppContext, input: ShoppingListInput) {
  await ensureGroceryList(ctx);
  const name = normalizeListName(input.name);
  try {
    const rows = await ctx.db
      .insert(shoppingLists)
      .values({
        householdId: ctx.identity.householdId,
        name,
        systemKey: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning(shoppingListSelect());
    const row = rows[0];
    if (!row) throw new Error("shopping list insert returned no row");
    return toPublicList(row);
  } catch (error) {
    if (isUniqueConstraint(error)) {
      throw new AppError("CONFLICT", "a shopping list with that name already exists");
    }
    throw error;
  }
}

export async function updateShoppingList(
  ctx: AppContext,
  listID: number,
  input: ShoppingListInput,
) {
  const existing = await loadShoppingListRow(ctx, listID);
  if (existing.systemKey === GROCERY_SYSTEM_KEY) {
    throw new AppError("BAD_REQUEST", "the Grocery list cannot be renamed");
  }
  const name = normalizeListName(input.name);
  try {
    const rows = await ctx.db
      .update(shoppingLists)
      .set({ name, updatedAt: new Date() })
      .where(
        and(eq(shoppingLists.id, listID), eq(shoppingLists.householdId, ctx.identity.householdId)),
      )
      .returning(shoppingListSelect());
    const row = rows[0];
    if (!row) throw new AppError("NOT_FOUND", "shopping list not found");
    return toPublicList(row, await listItemsForList(ctx, listID));
  } catch (error) {
    if (isUniqueConstraint(error)) {
      throw new AppError("CONFLICT", "a shopping list with that name already exists");
    }
    throw error;
  }
}

export async function deleteShoppingList(ctx: AppContext, listID: number) {
  const existing = await loadShoppingListRow(ctx, listID);
  if (existing.systemKey === GROCERY_SYSTEM_KEY) {
    throw new AppError("BAD_REQUEST", "the Grocery list cannot be deleted");
  }
  try {
    const rows = await ctx.db
      .delete(shoppingLists)
      .where(
        and(eq(shoppingLists.id, listID), eq(shoppingLists.householdId, ctx.identity.householdId)),
      )
      .returning({ id: shoppingLists.id });
    if (!rows[0]) throw new AppError("NOT_FOUND", "shopping list not found");
  } catch (error) {
    if (isGroceryDeleteError(error)) {
      throw new AppError("BAD_REQUEST", "the Grocery list cannot be deleted");
    }
    throw error;
  }
}

export async function getShoppingListItem(ctx: AppContext, itemID: number) {
  return loadShoppingListItem(ctx, itemID);
}

export async function createShoppingListItem(
  ctx: AppContext,
  listID: number,
  input: ShoppingListItemInput,
) {
  await loadShoppingListRow(ctx, listID);
  const normalized = normalizeItemInput(input);
  await validateProduct(ctx, normalized.product_id);
  await validateUnit(ctx, normalized.unit_code);
  const now = new Date();
  const rows = await ctx.db
    .insert(shoppingListItems)
    .values({
      shoppingListId: listID,
      productId: normalized.product_id,
      quantityValue: normalized.quantity_value,
      unitCode: normalized.unit_code,
      note: normalized.note,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: shoppingListItems.id });
  const itemID = rows[0]?.id;
  if (!itemID) throw new Error("shopping list item insert returned no row");
  return loadShoppingListItem(ctx, itemID);
}

export async function updateShoppingListItem(
  ctx: AppContext,
  itemID: number,
  input: ShoppingListItemUpdateInput,
) {
  const existing = await loadShoppingListItem(ctx, itemID);
  const normalized = normalizeItemInput(input);
  await validateProduct(ctx, normalized.product_id);
  await validateUnit(ctx, normalized.unit_code);
  const shoppingListID = input.shopping_list_id ?? existing.shopping_list_id;
  await loadShoppingListRow(ctx, shoppingListID);
  await ctx.db
    .update(shoppingListItems)
    .set({
      revision: sql`${shoppingListItems.revision} + 1`,
      shoppingListId: shoppingListID,
      productId: normalized.product_id,
      quantityValue: normalized.quantity_value,
      unitCode: normalized.unit_code,
      note: normalized.note,
      updatedAt: new Date(),
    })
    .where(eq(shoppingListItems.id, itemID));
  return loadShoppingListItem(ctx, itemID);
}

export async function deleteShoppingListItem(ctx: AppContext, itemID: number) {
  await loadShoppingListItem(ctx, itemID);
  const rows = await ctx.db
    .delete(shoppingListItems)
    .where(eq(shoppingListItems.id, itemID))
    .returning({ id: shoppingListItems.id });
  if (!rows[0]) throw new AppError("NOT_FOUND", "shopping list item not found");
}

export async function listTransferReceipts(ctx: AppContext) {
  const rows = await ctx.db
    .select({ receipt: shoppingTransferReceipts, existingInventoryId: inventoryItems.id })
    .from(shoppingTransferReceipts)
    .leftJoin(inventoryItems, eq(inventoryItems.id, shoppingTransferReceipts.inventoryItemId))
    .where(eq(shoppingTransferReceipts.householdId, ctx.identity.householdId))
    .orderBy(desc(shoppingTransferReceipts.createdAt))
    .limit(50);
  return {
    receipts: rows.map(({ receipt, existingInventoryId }) => ({
      ...receipt,
      createdAt: iso(receipt.createdAt)!,
      inventoryExists: existingInventoryId !== null,
    })),
  };
}

/** A D1 batch and database triggers bind validation, receipt and stock creation atomically.
 * Unique source identities survive source-list and inventory deletion. */
export async function putAwayShoppingItems(
  ctx: AppContext,
  input: PutAwayInput,
  checkSource = false,
) {
  if (
    !input.items.length ||
    input.items.length > 100 ||
    new Set(input.items.map((i) => i.shopping_list_item_id)).size !== input.items.length
  ) {
    throw new AppError("BAD_REQUEST", "Select between 1 and 100 distinct shopping items");
  }
  const inserts = [];
  for (const item of input.items) {
    const receipt = await ctx.db
      .select()
      .from(shoppingTransferReceipts)
      .where(
        and(
          eq(shoppingTransferReceipts.sourceItemId, item.shopping_list_item_id),
          eq(shoppingTransferReceipts.householdId, ctx.identity.householdId),
        ),
      )
      .limit(1);
    if (receipt[0]) continue;
    const source = await loadShoppingListItem(ctx, item.shopping_list_item_id);
    const inventory = normalizeInventoryInput(item);
    await validateUnit(ctx, inventory.unit_code);
    inserts.push(
      ctx.db
        .insert(shoppingTransferReceipts)
        .values({
          id: crypto.randomUUID(),
          householdId: ctx.identity.householdId,
          sourceItemId: source.id,
          sourceRevision: item.expected_revision ?? source.revision,
          checkSource,
          memberId: ctx.identity.memberId,
          productId: source.product_id,
          productName: source.product_name,
          quantityValue: inventory.quantity_value,
          unitCode: inventory.unit_code,
          expirationDate: inventory.expiration_date,
          note: inventory.note,
          createdAt: new Date(),
        })
        .onConflictDoNothing({ target: shoppingTransferReceipts.sourceItemId }),
    );
  }
  if (inserts.length) {
    try {
      await ctx.db.batch(inserts as [(typeof inserts)[number], ...typeof inserts]);
    } catch (error) {
      if (
        error instanceof Error &&
        /shopping transfer conflict/i.test(`${error.message} ${String(error.cause)}`)
      ) {
        throw new AppError(
          "CONFLICT",
          "A selected item changed. Refresh and review the batch again; nothing was put away.",
        );
      }
      throw error;
    }
  }
  const receipts = await ctx.db
    .select()
    .from(shoppingTransferReceipts)
    .where(
      and(
        eq(shoppingTransferReceipts.householdId, ctx.identity.householdId),
        inArray(
          shoppingTransferReceipts.sourceItemId,
          input.items.map((i) => i.shopping_list_item_id),
        ),
      ),
    );
  return { receipts: receipts.map((r) => ({ ...r, createdAt: iso(r.createdAt)! })) };
}

export async function checkShoppingListItem(
  ctx: AppContext,
  itemID: number,
  input: CheckShoppingListItemInput = {},
): Promise<CheckShoppingListItemResult> {
  const existing = await loadShoppingListItem(ctx, itemID);
  if (
    (input.expected_user_id !== undefined && input.expected_user_id !== ctx.identity.userId) ||
    (input.expected_household_id !== undefined &&
      input.expected_household_id !== ctx.identity.householdId) ||
    (input.expected_list_id !== undefined && input.expected_list_id !== existing.shopping_list_id)
  ) {
    throw new AppError(
      "CONFLICT",
      "Account, household or list changed. This saved check was not applied.",
    );
  }
  const checked = input.checked ?? true;
  if (!checked && input.inventory)
    throw new AppError("BAD_REQUEST", "inventory can only be added when checking an item");
  if (input.inventory) {
    const result = await putAwayShoppingItems(
      ctx,
      {
        items: [
          {
            ...input.inventory,
            shopping_list_item_id: itemID,
            expected_revision: input.expected_revision ?? existing.revision,
          },
        ],
      },
      true,
    );
    let item = await loadShoppingListItem(ctx, itemID);
    // An existing durable receipt still allows the explicit check action, without adding stock again.
    if (!item.checked_at)
      item = (
        await checkShoppingListItem(ctx, itemID, {
          ...input,
          inventory: null,
          expected_revision: input.expected_revision ?? item.revision,
        })
      ).item;
    return { item, inventory_item_id: result.receipts[0]?.inventoryItemId ?? null };
  }
  const rows = await ctx.db
    .update(shoppingListItems)
    .set({
      checkedAt: checked ? new Date() : null,
      checkedByMemberId: checked ? ctx.identity.memberId : null,
      revision: sql`${shoppingListItems.revision} + 1`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(shoppingListItems.id, itemID),
        eq(shoppingListItems.revision, input.expected_revision ?? existing.revision),
      ),
    )
    .returning({ id: shoppingListItems.id });
  if (!rows[0])
    throw new AppError(
      "CONFLICT",
      "This item changed in your household. Review the latest check before retrying.",
    );
  return { item: await loadShoppingListItem(ctx, itemID), inventory_item_id: null };
}
