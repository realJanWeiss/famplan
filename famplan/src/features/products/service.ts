import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { AppContext } from "../../server/context";
import { AppError } from "../../server/context";
import { products, units } from "../../server/db/schema";

export type Unit = {
  code: string;
  name: string;
  symbol: string;
  dimension: string;
  base_multiplier: number;
};

export type Product = {
  id: number;
  household_id: number;
  name: string;
  normalized_name: string;
  default_unit_code: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

function cleanName(value: string) {
  return value.trim().split(/\s+/).filter(Boolean).join(" ");
}

export function normalizeName(value: string) {
  return cleanName(value).toLowerCase();
}

function iso(value: Date | number | string | null | undefined) {
  if (value === null || value === undefined) return null;
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

function toProduct(row: typeof products.$inferSelect): Product {
  return {
    id: row.id,
    household_id: row.householdId,
    name: row.name,
    normalized_name: row.normalizedName,
    default_unit_code: row.defaultUnitCode,
    archived_at: iso(row.archivedAt),
    created_at: iso(row.createdAt)!,
    updated_at: iso(row.updatedAt)!,
  };
}

function isUniqueError(error: unknown) {
  return error instanceof Error && /unique|constraint/i.test(error.message);
}

export async function listUnits(ctx: AppContext) {
  const rows = await ctx.db.select().from(units).orderBy(asc(units.code));
  return {
    units: rows.map((unit): Unit => ({
      code: unit.code,
      name: unit.name,
      symbol: unit.symbol,
      dimension: unit.dimension,
      base_multiplier: unit.baseMultiplier,
    })),
  };
}

export async function listProducts(ctx: AppContext, includeArchived: boolean) {
  const where = includeArchived
    ? eq(products.householdId, ctx.identity.householdId)
    : and(eq(products.householdId, ctx.identity.householdId), isNull(products.archivedAt));
  const rows = await ctx.db
    .select()
    .from(products)
    .where(where)
    .orderBy(
      sql`${products.archivedAt} IS NOT NULL`,
      sql`lower(${products.name})`,
      asc(products.id),
    );
  return { products: rows.map(toProduct) };
}

export async function getProduct(ctx: AppContext, productId: number) {
  const row = await ctx.db
    .select()
    .from(products)
    .where(and(eq(products.householdId, ctx.identity.householdId), eq(products.id, productId)))
    .limit(1);
  if (!row[0]) throw new AppError("NOT_FOUND", "product not found");
  return toProduct(row[0]);
}

async function validateUnit(ctx: AppContext, code: string | null | undefined) {
  const normalized = code?.trim().toLowerCase() ?? "";
  if (!normalized) return null;
  const row = await ctx.db
    .select({ code: units.code })
    .from(units)
    .where(eq(units.code, normalized))
    .limit(1);
  if (!row[0]) throw new AppError("BAD_REQUEST", "unit not found");
  return row[0].code;
}

export async function createProduct(
  ctx: AppContext,
  input: { name: string; default_unit_code: string | null },
) {
  const name = cleanName(input.name);
  if (!name) throw new AppError("BAD_REQUEST", "product name must not be empty");
  const defaultUnitCode = await validateUnit(ctx, input.default_unit_code);
  const now = new Date();
  try {
    const rows = await ctx.db
      .insert(products)
      .values({
        householdId: ctx.identity.householdId,
        name,
        normalizedName: normalizeName(name),
        defaultUnitCode,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    if (!rows[0]) throw new Error("product insert returned no row");
    return toProduct(rows[0]);
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError("CONFLICT", "a product with that name already exists");
    }
    throw error;
  }
}

export async function updateProduct(
  ctx: AppContext,
  productId: number,
  input: { name: string; default_unit_code: string | null },
) {
  await getProduct(ctx, productId);
  const name = cleanName(input.name);
  if (!name) throw new AppError("BAD_REQUEST", "product name must not be empty");
  const defaultUnitCode = await validateUnit(ctx, input.default_unit_code);
  try {
    const rows = await ctx.db
      .update(products)
      .set({ name, normalizedName: normalizeName(name), defaultUnitCode, updatedAt: new Date() })
      .where(and(eq(products.householdId, ctx.identity.householdId), eq(products.id, productId)))
      .returning();
    if (!rows[0]) throw new AppError("NOT_FOUND", "product not found");
    return toProduct(rows[0]);
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError("CONFLICT", "a product with that name already exists");
    }
    throw error;
  }
}

export async function archiveProduct(ctx: AppContext, productId: number) {
  const existing = await getProduct(ctx, productId);
  if (existing.archived_at) return existing;
  const rows = await ctx.db
    .update(products)
    .set({ archivedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(products.householdId, ctx.identity.householdId), eq(products.id, productId)))
    .returning();
  if (!rows[0]) throw new AppError("NOT_FOUND", "product not found");
  return toProduct(rows[0]);
}
