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
import { iso } from "../../server/format";

export type InventoryInput = {
  product_id: number;
  quantity_value: number;
  unit_code: string;
  expiration_date: string | null;
  note: string | null;
  source_shopping_item_id: number | null;
};

export type InventoryItem = {
  id: number;
  household_id: number;
  product_id: number;
  product_name: string;
  source_shopping_item_id: number | null;
  quantity_value: number;
  unit_code: string;
  unit_name: string;
  unit_symbol: string;
  expiration_date: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
};

function normalizeDate(value: string) {
  const date = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new AppError("BAD_REQUEST", "expiration date must use YYYY-MM-DD format");
  }
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new AppError("BAD_REQUEST", "expiration date must be a valid calendar date");
  }
  return date;
}

function normalizeNote(value: string | null | undefined) {
  const note = value?.trim();
  return note ? note : null;
}

function normalizeInput(input: InventoryInput) {
  if (!Number.isInteger(input.product_id) || input.product_id <= 0) {
    throw new AppError("BAD_REQUEST", "product not found");
  }
  if (!Number.isFinite(input.quantity_value) || input.quantity_value < 0) {
    throw new AppError("BAD_REQUEST", "inventory quantity must be zero or greater");
  }

  const unitCode = input.unit_code.trim().toLowerCase();
  if (!unitCode) {
    throw new AppError("BAD_REQUEST", "inventory unit is required");
  }

  return {
    product_id: input.product_id,
    quantity_value: input.quantity_value,
    unit_code: unitCode,
    expiration_date: input.expiration_date?.trim() ? normalizeDate(input.expiration_date) : null,
    note: normalizeNote(input.note),
    source_shopping_item_id: input.source_shopping_item_id ?? null,
  };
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

async function validateSourceShoppingItem(
  ctx: AppContext,
  sourceShoppingItemID: number | null,
  productID: number,
) {
  if (sourceShoppingItemID === null) return;
  if (!Number.isInteger(sourceShoppingItemID) || sourceShoppingItemID <= 0) {
    throw new AppError("BAD_REQUEST", "shopping item not found");
  }

  const rows = await ctx.db
    .select({ productId: shoppingListItems.productId })
    .from(shoppingListItems)
    .innerJoin(shoppingLists, eq(shoppingLists.id, shoppingListItems.shoppingListId))
    .where(
      and(
        eq(shoppingListItems.id, sourceShoppingItemID),
        eq(shoppingLists.householdId, ctx.identity.householdId),
      ),
    )
    .limit(1);
  if (!rows[0]) throw new AppError("BAD_REQUEST", "shopping item not found");
  if (rows[0].productId !== productID) {
    throw new AppError("BAD_REQUEST", "shopping item product does not match inventory product");
  }
}

function inventorySelect() {
  return {
    id: inventoryItems.id,
    householdId: inventoryItems.householdId,
    productId: inventoryItems.productId,
    productName: products.name,
    sourceShoppingItemId: inventoryItems.sourceShoppingItemId,
    quantityValue: inventoryItems.quantityValue,
    unitCode: inventoryItems.unitCode,
    unitName: units.name,
    unitSymbol: units.symbol,
    expirationDate: inventoryItems.expirationDate,
    note: inventoryItems.note,
    createdAt: inventoryItems.createdAt,
    updatedAt: inventoryItems.updatedAt,
  };
}

type InventoryRow = {
  id: number;
  householdId: number;
  productId: number;
  productName: string;
  sourceShoppingItemId: number | null;
  quantityValue: number;
  unitCode: string;
  unitName: string;
  unitSymbol: string;
  expirationDate: string | null;
  note: string | null;
  createdAt: Date | number | string;
  updatedAt: Date | number | string;
};

function toPublicInventoryItem(row: InventoryRow): InventoryItem {
  return {
    id: row.id,
    household_id: row.householdId,
    product_id: row.productId,
    product_name: row.productName,
    source_shopping_item_id: row.sourceShoppingItemId,
    quantity_value: row.quantityValue,
    unit_code: row.unitCode,
    unit_name: row.unitName,
    unit_symbol: row.unitSymbol,
    expiration_date: row.expirationDate,
    note: row.note,
    created_at: iso(row.createdAt)!,
    updated_at: iso(row.updatedAt)!,
  };
}

async function loadInventoryItem(ctx: AppContext, itemID: number) {
  const rows = await ctx.db
    .select(inventorySelect())
    .from(inventoryItems)
    .innerJoin(products, eq(products.id, inventoryItems.productId))
    .innerJoin(units, eq(units.code, inventoryItems.unitCode))
    .where(
      and(eq(inventoryItems.id, itemID), eq(inventoryItems.householdId, ctx.identity.householdId)),
    )
    .limit(1);
  const row = rows[0];
  if (!row) throw new AppError("NOT_FOUND", "inventory item not found");
  return toPublicInventoryItem(row);
}

export async function listInventory(ctx: AppContext) {
  const rows = await ctx.db
    .select(inventorySelect())
    .from(inventoryItems)
    .innerJoin(products, eq(products.id, inventoryItems.productId))
    .innerJoin(units, eq(units.code, inventoryItems.unitCode))
    .where(eq(inventoryItems.householdId, ctx.identity.householdId))
    .orderBy(
      sql`${inventoryItems.expirationDate} IS NULL`,
      asc(inventoryItems.expirationDate),
      sql`lower(${products.name})`,
      asc(inventoryItems.id),
    );
  return { items: rows.map(toPublicInventoryItem) };
}

export async function getInventoryItem(ctx: AppContext, itemID: number) {
  return loadInventoryItem(ctx, itemID);
}

export async function createInventoryItem(ctx: AppContext, input: InventoryInput) {
  const normalized = normalizeInput(input);
  await validateProduct(ctx, normalized.product_id);
  await validateUnit(ctx, normalized.unit_code);
  await validateSourceShoppingItem(ctx, normalized.source_shopping_item_id, normalized.product_id);

  const now = new Date();
  const rows = await ctx.db
    .insert(inventoryItems)
    .values({
      householdId: ctx.identity.householdId,
      productId: normalized.product_id,
      sourceShoppingItemId: normalized.source_shopping_item_id,
      quantityValue: normalized.quantity_value,
      unitCode: normalized.unit_code,
      expirationDate: normalized.expiration_date,
      note: normalized.note,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: inventoryItems.id });
  const itemID = rows[0]?.id;
  if (!itemID) throw new Error("inventory insert returned no row");
  return loadInventoryItem(ctx, itemID);
}

export async function updateInventoryItem(ctx: AppContext, itemID: number, input: InventoryInput) {
  await loadInventoryItem(ctx, itemID);
  const normalized = normalizeInput(input);
  await validateProduct(ctx, normalized.product_id);
  await validateUnit(ctx, normalized.unit_code);
  await validateSourceShoppingItem(ctx, normalized.source_shopping_item_id, normalized.product_id);

  const rows = await ctx.db
    .update(inventoryItems)
    .set({
      productId: normalized.product_id,
      sourceShoppingItemId: normalized.source_shopping_item_id,
      quantityValue: normalized.quantity_value,
      unitCode: normalized.unit_code,
      expirationDate: normalized.expiration_date,
      note: normalized.note,
      updatedAt: new Date(),
    })
    .where(
      and(eq(inventoryItems.id, itemID), eq(inventoryItems.householdId, ctx.identity.householdId)),
    )
    .returning({ id: inventoryItems.id });
  if (!rows[0]) throw new AppError("NOT_FOUND", "inventory item not found");
  return loadInventoryItem(ctx, itemID);
}

export async function deleteInventoryItem(ctx: AppContext, itemID: number) {
  const rows = await ctx.db
    .delete(inventoryItems)
    .where(
      and(eq(inventoryItems.id, itemID), eq(inventoryItems.householdId, ctx.identity.householdId)),
    )
    .returning({ id: inventoryItems.id });
  if (!rows[0]) throw new AppError("NOT_FOUND", "inventory item not found");
}
