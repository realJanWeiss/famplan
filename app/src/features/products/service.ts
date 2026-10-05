import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  type CatalogContext,
  requireCatalogEditor,
  householdProductScope,
} from "../../server/catalog-context";
import { AppError, type AppContext } from "../../server/context";
import {
  inventoryItems,
  products,
  recipeIngredients,
  shoppingListItems,
  units,
} from "../../server/db/schema";
import { cleanName, iso } from "../../server/format";
import { productsCreateInputSchema, type ProductInput } from "./schema";

export type Unit = {
  code: string;
  name: string;
  symbol: string;
  dimension: string;
  base_multiplier: number;
};

export type Product = ReturnType<typeof toProduct>;

export function normalizeName(value: string) {
  return cleanName(value).toLowerCase();
}

function toProduct(row: typeof products.$inferSelect) {
  return {
    id: row.id,
    catalog_id: row.catalogId,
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

export async function listUnits(ctx: Pick<CatalogContext, "db">) {
  const rows = await ctx.db.select().from(units).orderBy(asc(units.code));
  const preferredOrder = ["pcs", "g", "kg", "ml", "l", "tsp", "tbsp"];
  rows.sort((left, right) => {
    const leftIndex = preferredOrder.indexOf(left.code);
    const rightIndex = preferredOrder.indexOf(right.code);
    if (leftIndex !== rightIndex) {
      return (leftIndex < 0 ? Infinity : leftIndex) - (rightIndex < 0 ? Infinity : rightIndex);
    }
    return left.name.localeCompare(right.name);
  });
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

export async function listProducts(ctx: CatalogContext, includeArchived: boolean) {
  const where = includeArchived
    ? eq(products.catalogId, ctx.identity.catalogId)
    : and(eq(products.catalogId, ctx.identity.catalogId), isNull(products.archivedAt));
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

export async function getProduct(ctx: CatalogContext, productId: number) {
  const row = await ctx.db
    .select()
    .from(products)
    .where(and(eq(products.catalogId, ctx.identity.catalogId), eq(products.id, productId)))
    .limit(1);
  if (!row[0]) throw new AppError("NOT_FOUND", "product not found");
  return toProduct(row[0]);
}

export async function validateHouseholdProduct(ctx: AppContext, productID: number) {
  const rows = await ctx.db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.id, productID), householdProductScope(ctx)))
    .limit(1);
  if (!rows[0]) throw new AppError("BAD_REQUEST", "product not found");
}

export async function validateUnit(
  ctx: Pick<CatalogContext, "db">,
  code: string | null | undefined,
) {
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

export async function createProduct(ctx: CatalogContext, input: ProductInput) {
  requireCatalogEditor(ctx);
  const name = cleanName(input.name);
  if (!name) throw new AppError("BAD_REQUEST", "product name must not be empty");
  const defaultUnitCode = await validateUnit(ctx, input.default_unit_code);
  const now = new Date();
  try {
    const rows = await ctx.db
      .insert(products)
      .values({
        catalogId: ctx.identity.catalogId,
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

export async function createProducts(ctx: CatalogContext, input: ProductInput[]) {
  requireCatalogEditor(ctx);
  const parsed = productsCreateInputSchema.parse({ products: input });
  const normalized = parsed.products.map((product) => {
    const name = cleanName(product.name);
    if (!name) throw new AppError("BAD_REQUEST", "product name must not be empty");
    return {
      name,
      normalizedName: normalizeName(name),
      defaultUnitCode: product.default_unit_code?.trim().toLowerCase() || null,
    };
  });
  const codes = [
    ...new Set(normalized.flatMap((row) => (row.defaultUnitCode ? [row.defaultUnitCode] : []))),
  ];
  if (codes.length) {
    const valid = await ctx.db
      .select({ code: units.code })
      .from(units)
      .where(inArray(units.code, codes));
    if (valid.length !== codes.length) throw new AppError("BAD_REQUEST", "unit not found");
  }
  const now = new Date();
  // D1 batches are transactional; individual inserts stay below its bind parameter limit.
  const [first, ...rest] = normalized.map((row) =>
    ctx.db
      .insert(products)
      .values({
        ...row,
        catalogId: ctx.identity.catalogId,
        createdAt: now,
        updatedAt: now,
      })
      .returning(),
  );
  try {
    const results = await ctx.db.batch([first!, ...rest]);
    return { products: results.flat().map(toProduct) };
  } catch (error) {
    if (isUniqueError(error))
      throw new AppError("CONFLICT", "a product with that name already exists");
    throw error;
  }
}

export async function updateProduct(ctx: CatalogContext, productId: number, input: ProductInput) {
  requireCatalogEditor(ctx);
  await getProduct(ctx, productId);
  const name = cleanName(input.name);
  if (!name) throw new AppError("BAD_REQUEST", "product name must not be empty");
  const defaultUnitCode = await validateUnit(ctx, input.default_unit_code);
  try {
    const rows = await ctx.db
      .update(products)
      .set({ name, normalizedName: normalizeName(name), defaultUnitCode, updatedAt: new Date() })
      .where(and(eq(products.catalogId, ctx.identity.catalogId), eq(products.id, productId)))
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

async function setProductArchived(ctx: CatalogContext, productId: number, archived: boolean) {
  requireCatalogEditor(ctx);
  const existing = await getProduct(ctx, productId);
  if (Boolean(existing.archived_at) === archived) return existing;
  const now = new Date();
  const rows = await ctx.db
    .update(products)
    .set({ archivedAt: archived ? now : null, updatedAt: now })
    .where(and(eq(products.catalogId, ctx.identity.catalogId), eq(products.id, productId)))
    .returning();
  if (!rows[0]) throw new AppError("NOT_FOUND", "product not found");
  return toProduct(rows[0]);
}

export function archiveProduct(ctx: CatalogContext, productId: number) {
  return setProductArchived(ctx, productId, true);
}

export function unarchiveProduct(ctx: CatalogContext, productId: number) {
  return setProductArchived(ctx, productId, false);
}

async function hasProductReferences(ctx: CatalogContext, productId: number) {
  const [recipeReference, shoppingReference, inventoryReference] = await Promise.all([
    ctx.db
      .select({ id: recipeIngredients.id })
      .from(recipeIngredients)
      .where(eq(recipeIngredients.productId, productId))
      .limit(1),
    ctx.db
      .select({ id: shoppingListItems.id })
      .from(shoppingListItems)
      .where(eq(shoppingListItems.productId, productId))
      .limit(1),
    ctx.db
      .select({ id: inventoryItems.id })
      .from(inventoryItems)
      .where(eq(inventoryItems.productId, productId))
      .limit(1),
  ]);

  return (
    recipeReference.length > 0 || shoppingReference.length > 0 || inventoryReference.length > 0
  );
}

export async function deleteProduct(ctx: CatalogContext, productId: number) {
  requireCatalogEditor(ctx);
  await getProduct(ctx, productId);
  try {
    if (await hasProductReferences(ctx, productId)) {
      throw new AppError("CONFLICT", "product is referenced and cannot be deleted");
    }
    const rows = await ctx.db
      .delete(products)
      .where(and(eq(products.catalogId, ctx.identity.catalogId), eq(products.id, productId)))
      .returning({ id: products.id });
    if (!rows[0]) throw new AppError("NOT_FOUND", "product not found");
  } catch (error) {
    if (error instanceof Error && /foreign key/i.test(error.message)) {
      throw new AppError("CONFLICT", "product is referenced and cannot be deleted");
    }
    throw error;
  }
}

export async function listHouseholdProducts(ctx: AppContext, includeArchived: boolean) {
  const rows = await ctx.db
    .select()
    .from(products)
    .where(
      and(householdProductScope(ctx), includeArchived ? undefined : isNull(products.archivedAt)),
    )
    .orderBy(sql`lower(${products.name})`, asc(products.id));
  return { products: rows.map(toProduct) };
}
