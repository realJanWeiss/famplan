import { and, asc, eq, sql } from "drizzle-orm";
import type { AppContext } from "../../server/context";
import { AppError } from "../../server/context";
import {
  inventoryItems,
  products,
  shoppingListItems,
  shoppingLists,
  units,
} from "../../server/db/schema";
import { cleanName, iso } from "../../server/format";

export const GROCERY_SYSTEM_KEY = "grocery" as const;
export const GROCERY_LIST_NAME = "Grocery" as const;

export type ShoppingListItemInput = {
  product_id: number;
  quantity_value: number;
  unit_code: string;
  note: string | null;
};

export type ShoppingListUpdateInput = {
  name: string;
};

export type ShoppingListItemUpdateInput = ShoppingListItemInput & {
  shopping_list_id?: number;
};

export type ShoppingInventoryInput = {
  quantity_value: number;
  unit_code: string;
  expiration_date?: string | null;
  note?: string | null;
};

export type CheckShoppingListItemInput = {
  checked?: boolean;
  inventory?: ShoppingInventoryInput | null;
};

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
  note: string | null;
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

function normalizeDate(value: string, fieldName: string) {
  const date = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new AppError("BAD_REQUEST", `${fieldName} must use YYYY-MM-DD format`);
  }
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new AppError("BAD_REQUEST", `${fieldName} must be a valid calendar date`);
  }
  return date;
}

function normalizeNote(value: string | null | undefined) {
  const note = value?.trim();
  return note ? note : null;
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
    note: normalizeNote(input.note),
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
    expiration_date: input.expiration_date?.trim()
      ? normalizeDate(input.expiration_date, "expiration date")
      : null,
    note: normalizeNote(input.note),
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
    .where(and(eq(products.id, productID), eq(products.householdId, ctx.identity.householdId)))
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
    note: row.note,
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

async function ensureGroceryList(ctx: AppContext) {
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
    .orderBy(
      sql`${shoppingListItems.checkedAt} IS NOT NULL`,
      sql`lower(${products.name})`,
      asc(shoppingListItems.id),
    );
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

export async function createShoppingList(ctx: AppContext, input: ShoppingListUpdateInput) {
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
  input: ShoppingListUpdateInput,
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

export async function checkShoppingListItem(
  ctx: AppContext,
  itemID: number,
  input: CheckShoppingListItemInput = {},
): Promise<CheckShoppingListItemResult> {
  const existing = await loadShoppingListItem(ctx, itemID);
  const checked = input.checked ?? true;
  const inventory = input.inventory ?? null;
  if (!checked && inventory) {
    throw new AppError("BAD_REQUEST", "inventory can only be added when checking an item");
  }
  const normalizedInventory = inventory ? normalizeInventoryInput(inventory) : null;
  if (normalizedInventory) await validateUnit(ctx, normalizedInventory.unit_code);

  const checkedAt = checked ? new Date() : null;
  const update = ctx.db
    .update(shoppingListItems)
    .set({
      checkedAt,
      checkedByMemberId: checked ? ctx.identity.memberId : null,
      updatedAt: new Date(),
    })
    .where(eq(shoppingListItems.id, itemID))
    .returning({ id: shoppingListItems.id });

  if (!normalizedInventory) {
    const results = (await ctx.db.batch([update] as any)) as Array<Array<{ id: number }>>;
    if (!results[0]?.[0]) throw new AppError("NOT_FOUND", "shopping list item not found");
    return { item: await loadShoppingListItem(ctx, itemID), inventory_item_id: null };
  }

  const inventoryInsert = ctx.db
    .insert(inventoryItems)
    .values({
      householdId: ctx.identity.householdId,
      productId: existing.product_id,
      quantityValue: normalizedInventory.quantity_value,
      unitCode: normalizedInventory.unit_code,
      expirationDate: normalizedInventory.expiration_date,
      note: normalizedInventory.note,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning({ id: inventoryItems.id });

  const results = (await ctx.db.batch([update, inventoryInsert] as any)) as Array<
    Array<{ id: number }>
  >;
  const updatedItem = results[0]?.[0];
  const inventoryItemID = results[1]?.[0]?.id;
  if (!updatedItem || !inventoryItemID) {
    throw new Error("shopping check batch returned no rows");
  }
  return {
    item: await loadShoppingListItem(ctx, itemID),
    inventory_item_id: inventoryItemID,
  };
}
