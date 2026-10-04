import { asc, eq, inArray } from "drizzle-orm";
import { AppError, type AuthContext, type AppContext } from "./context";
import {
  catalogMembers,
  catalogs,
  householdCatalogs,
  householdMembers,
  products,
  recipes,
} from "./db/schema";

export type CatalogMembership = {
  id: number;
  name: string;
  role: string;
  household_ids: number[];
  default_household_ids?: number[];
};
export type CatalogContext = AuthContext & {
  identity: AuthContext["identity"] & { catalogId: number; catalogRole: string };
};

export async function userCatalogs(ctx: AuthContext): Promise<CatalogMembership[]> {
  const direct = await ctx.db
    .select({ id: catalogs.id, name: catalogs.name, role: catalogMembers.role })
    .from(catalogMembers)
    .innerJoin(catalogs, eq(catalogs.id, catalogMembers.catalogId))
    .where(eq(catalogMembers.userId, ctx.identity.userId))
    .orderBy(asc(catalogs.id));
  const shared = await ctx.db
    .select({
      id: catalogs.id,
      name: catalogs.name,
      householdId: householdCatalogs.householdId,
      accessRole: householdCatalogs.accessRole,
      isDefault: householdCatalogs.isDefault,
    })
    .from(catalogs)
    .innerJoin(householdCatalogs, eq(householdCatalogs.catalogId, catalogs.id))
    .innerJoin(householdMembers, eq(householdMembers.householdId, householdCatalogs.householdId))
    .where(eq(householdMembers.userId, ctx.identity.userId))
    .orderBy(asc(catalogs.id));
  const available = new Map<number, CatalogMembership>(
    direct.map((item) => [item.id, { ...item, household_ids: [], default_household_ids: [] }]),
  );
  for (const item of shared) {
    let catalog = available.get(item.id);
    if (!catalog) {
      catalog = {
        id: item.id,
        name: item.name,
        role: item.accessRole,
        household_ids: [],
        default_household_ids: [],
      };
      available.set(item.id, catalog);
    }
    if (item.accessRole === "editor" && catalog.role === "viewer") catalog.role = "editor";
    if (item.isDefault) catalog.default_household_ids!.push(item.householdId);
    if (!catalog.household_ids.includes(item.householdId))
      catalog.household_ids.push(item.householdId);
  }
  return [...available.values()];
}

export async function selectCatalogContext(
  ctx: AuthContext,
  catalogId: number,
): Promise<CatalogContext> {
  const membership = (await userCatalogs(ctx)).find((item) => item.id === catalogId);
  if (!membership) throw new AppError("FORBIDDEN", "catalog access denied");
  return { ...ctx, identity: { ...ctx.identity, catalogId, catalogRole: membership.role } };
}

/** Resolve the household's destination without depending on a browser selection cookie. */
export async function householdDefaultCatalog(ctx: AppContext): Promise<CatalogContext> {
  const available = (await userCatalogs(ctx)).filter(
    (item) =>
      item.household_ids.includes(ctx.identity.householdId) &&
      ["owner", "editor"].includes(item.role),
  );
  const selected =
    available.find((item) => item.default_household_ids?.includes(ctx.identity.householdId)) ??
    available.find((item) => item.role === "owner") ??
    available[0];
  if (!selected)
    throw new AppError(
      "FORBIDDEN",
      "Ask your household administrator for permission to add products and recipes",
    );
  return selectCatalogContext(ctx, selected.id);
}

export async function householdItemCatalog(
  ctx: AppContext,
  kind: "product" | "recipe",
  id: number,
) {
  const table = kind === "product" ? products : recipes;
  const [item] = await ctx.db
    .select({ catalogId: table.catalogId })
    .from(table)
    .where(eq(table.id, id))
    .limit(1);
  const linked = await householdCatalogIds(ctx);
  if (!item || !linked.some((link) => link.id === item.catalogId))
    throw new AppError("NOT_FOUND", `${kind} not found`);
  return selectCatalogContext(ctx, item.catalogId);
}

export async function householdSelectedCatalog(ctx: AppContext, catalogId: number) {
  const linked = await householdCatalogIds(ctx);
  if (!linked.some((link) => link.id === catalogId))
    throw new AppError("FORBIDDEN", "Collection is not shared with this household");
  return selectCatalogContext(ctx, catalogId);
}

export function requireCatalogEditor(ctx: CatalogContext) {
  if (ctx.identity.catalogRole !== "owner" && ctx.identity.catalogRole !== "editor") {
    throw new AppError("FORBIDDEN", "catalog editor permission required");
  }
}

export function householdCatalogIds(ctx: AppContext) {
  return ctx.db
    .select({ id: householdCatalogs.catalogId })
    .from(householdCatalogs)
    .where(eq(householdCatalogs.householdId, ctx.identity.householdId));
}

export function householdProductScope(ctx: AppContext) {
  return inArray(products.catalogId, householdCatalogIds(ctx));
}

export function householdRecipeScope(ctx: AppContext) {
  return inArray(recipes.catalogId, householdCatalogIds(ctx));
}
