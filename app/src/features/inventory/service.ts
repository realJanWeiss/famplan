import { validateHouseholdProduct, validateUnit } from "../products/service";
import { and, asc, eq, sql } from "drizzle-orm";
import { AppError, type AppContext } from "../../server/context";
import { inventoryItems, products, units } from "../../server/db/schema";
import { iso } from "../../server/format";
import { normalizeOptionalIsoDate, normalizeQuantityInput } from "../../server/validation";
import { formatAmount } from "../products/format-unit";
import type { InventoryInput, InventoryUpdateInput } from "./schema";

export type InventoryItem = ReturnType<typeof toPublicInventoryItem>;

function normalizeInput(input: InventoryInput) {
  if (!Number.isInteger(input.product_id) || input.product_id <= 0) {
    throw new AppError("BAD_REQUEST", "product not found");
  }
  return {
    product_id: input.product_id,
    ...normalizeQuantityInput(input, "inventory"),
    expiration_date: normalizeOptionalIsoDate(input.expiration_date, "expiration date"),
  };
}

function inventoryQuery(ctx: AppContext) {
  const selection = {
    id: inventoryItems.id,
    householdId: inventoryItems.householdId,
    productId: inventoryItems.productId,
    productName: products.name,
    quantityValue: inventoryItems.quantityValue,
    unitCode: inventoryItems.unitCode,
    unitName: units.name,
    unitSymbol: units.symbol,
    expirationDate: inventoryItems.expirationDate,
    note: inventoryItems.note,
    revision: inventoryItems.revision,
    createdAt: inventoryItems.createdAt,
    updatedAt: inventoryItems.updatedAt,
  };
  return ctx.db
    .select(selection)
    .from(inventoryItems)
    .innerJoin(products, eq(products.id, inventoryItems.productId))
    .innerJoin(units, eq(units.code, inventoryItems.unitCode));
}

type InventoryRow = Awaited<ReturnType<typeof inventoryQuery>>[number];

function toPublicInventoryItem(row: InventoryRow) {
  return {
    id: row.id,
    household_id: row.householdId,
    product_id: row.productId,
    product_name: row.productName,
    quantity_value: row.quantityValue,
    unit_code: row.unitCode,
    unit_name: row.unitName,
    unit_symbol: row.unitSymbol,
    expiration_date: row.expirationDate,
    note: row.note,
    revision: row.revision,
    created_at: iso(row.createdAt)!,
    updated_at: iso(row.updatedAt)!,
  };
}

async function loadInventoryItem(ctx: AppContext, itemID: number) {
  const rows = await inventoryQuery(ctx)
    .where(
      and(eq(inventoryItems.id, itemID), eq(inventoryItems.householdId, ctx.identity.householdId)),
    )
    .limit(1);
  const row = rows[0];
  if (!row) throw new AppError("NOT_FOUND", "inventory item not found");
  return toPublicInventoryItem(row);
}

export async function listInventory(ctx: AppContext) {
  const rows = await inventoryQuery(ctx)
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
  await validateHouseholdProduct(ctx, normalized.product_id);
  await validateUnit(ctx, normalized.unit_code);

  const now = new Date();
  const rows = await ctx.db
    .insert(inventoryItems)
    .values({
      householdId: ctx.identity.householdId,
      productId: normalized.product_id,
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

export async function updateInventoryItem(
  ctx: AppContext,
  itemID: number,
  input: InventoryUpdateInput,
) {
  await loadInventoryItem(ctx, itemID);
  const normalized = normalizeInput(input);
  await validateHouseholdProduct(ctx, normalized.product_id);
  await validateUnit(ctx, normalized.unit_code);

  const rows = await ctx.db
    .update(inventoryItems)
    .set({
      productId: normalized.product_id,
      quantityValue: normalized.quantity_value,
      unitCode: normalized.unit_code,
      expirationDate: normalized.expiration_date,
      note: normalized.note,
      revision: sql`${inventoryItems.revision} + 1`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(inventoryItems.id, itemID),
        eq(inventoryItems.householdId, ctx.identity.householdId),
        input.expected_revision === undefined
          ? undefined
          : eq(inventoryItems.revision, input.expected_revision),
      ),
    )
    .returning({ id: inventoryItems.id });
  if (!rows[0]) {
    const latest = await loadInventoryItem(ctx, itemID);
    throw new AppError(
      "CONFLICT",
      `This entry changed while you were editing it. The latest recorded amount is ${formatAmount(latest.quantity_value, latest.unit_symbol)}. Your draft is still here.`,
    );
  }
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
