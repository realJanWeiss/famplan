import { and, asc, eq, isNull, inArray, sql } from "drizzle-orm";
import { AppError, type AuthContext, type AppContext } from "../../server/context";
import {
  selectCatalogContext,
  userCatalogs,
  householdSelectedCatalog,
  requireCatalogEditor,
  type CatalogContext,
} from "../../server/catalog-context";
import {
  catalogMembers,
  catalogs,
  householdCatalogs,
  householdMembers,
  households,
  user,
} from "../../server/db/schema";

export async function createCatalog(ctx: AuthContext, input: { name: string }) {
  const name = input.name.trim();
  if (!name || name.length > 100) throw new AppError("BAD_REQUEST", "invalid catalog name");
  const [created] = await ctx.db.batch([
    ctx.db
      .insert(catalogs)
      .values({ name, createdByUserId: ctx.identity.userId, createdAt: new Date() })
      .returning({ id: catalogs.id }),
    ctx.db.insert(catalogMembers).values({
      catalogId: sql<number>`last_insert_rowid()`,
      userId: ctx.identity.userId,
      role: "owner",
    }),
  ]);
  return { id: created[0].id, name, role: "owner" };
}

export async function addCatalogMember(
  ctx: CatalogContext,
  input: { userId?: string; username?: string; role: "editor" | "viewer" },
) {
  if (ctx.identity.catalogRole !== "owner")
    throw new AppError("FORBIDDEN", "catalog owner permission required");
  const [existing] = await ctx.db
    .select({ id: user.id })
    .from(user)
    .where(
      and(
        input.userId
          ? eq(user.id, input.userId)
          : eq(user.username, input.username?.trim().toLowerCase() ?? ""),
        isNull(user.disabledAt),
      ),
    )
    .limit(1);
  if (!existing) throw new AppError("NOT_FOUND", "user not found");
  const [current] = await ctx.db
    .select()
    .from(catalogMembers)
    .where(
      and(
        eq(catalogMembers.catalogId, ctx.identity.catalogId),
        eq(catalogMembers.userId, existing.id),
      ),
    )
    .limit(1);
  if (current?.role === "owner")
    throw new AppError("BAD_REQUEST", "catalog owner permission cannot be changed");
  await ctx.db
    .insert(catalogMembers)
    .values({ catalogId: ctx.identity.catalogId, userId: existing.id, role: input.role })
    .onConflictDoUpdate({
      target: [catalogMembers.catalogId, catalogMembers.userId],
      set: { role: input.role },
    });
  return { catalog_id: ctx.identity.catalogId, user_id: existing.id, role: input.role };
}

export async function attachCatalog(
  ctx: AuthContext,
  input: { householdId: number; catalogId: number },
) {
  const catalog = await selectCatalogContext(ctx, input.catalogId);
  if (catalog.identity.catalogRole !== "owner")
    throw new AppError("FORBIDDEN", "catalog owner permission required");
  const [membership] = await ctx.db
    .select({ role: householdMembers.role })
    .from(householdMembers)
    .where(
      and(
        eq(householdMembers.householdId, input.householdId),
        eq(householdMembers.userId, ctx.identity.userId),
      ),
    )
    .limit(1);
  if (!membership || !["owner", "admin"].includes(membership.role))
    throw new AppError("FORBIDDEN", "household administrator permission required");
  await ctx.db
    .insert(householdCatalogs)
    .values({ householdId: input.householdId, catalogId: input.catalogId })
    .onConflictDoNothing();
  return { household_id: input.householdId, catalog_id: input.catalogId };
}

export async function listCatalogMembers(ctx: CatalogContext) {
  const members = await ctx.db
    .select({
      user_id: user.id,
      username: user.username,
      display_name: user.name,
      role: catalogMembers.role,
    })
    .from(catalogMembers)
    .innerJoin(user, eq(user.id, catalogMembers.userId))
    .where(eq(catalogMembers.catalogId, ctx.identity.catalogId))
    .orderBy(asc(user.name));
  return { catalog_id: ctx.identity.catalogId, members };
}

export async function removeCatalogMember(ctx: CatalogContext, userId: string) {
  if (ctx.identity.catalogRole !== "owner")
    throw new AppError("FORBIDDEN", "catalog owner permission required");
  const [member] = await ctx.db
    .select()
    .from(catalogMembers)
    .where(
      and(eq(catalogMembers.catalogId, ctx.identity.catalogId), eq(catalogMembers.userId, userId)),
    )
    .limit(1);
  if (!member) throw new AppError("NOT_FOUND", "catalog member not found");
  if (member.role === "owner") throw new AppError("BAD_REQUEST", "catalog owner cannot be removed");
  await ctx.db.delete(catalogMembers).where(eq(catalogMembers.id, member.id));
  return { removed: true, catalog_id: ctx.identity.catalogId, user_id: userId };
}

export async function shareWithHousehold(
  ctx: CatalogContext,
  input: { householdName: string; role: "viewer" | "editor" },
) {
  if (ctx.identity.catalogRole !== "owner")
    throw new AppError("FORBIDDEN", "Only the collection owner can share it");
  const [target] = await ctx.db
    .select({ id: households.id, name: households.name })
    .from(households)
    .where(eq(households.name, input.householdName.trim()))
    .limit(1);
  if (!target)
    throw new AppError(
      "NOT_FOUND",
      "Household not found. Ask its administrator for the exact name.",
    );
  // An owner can grant access to their own definitions; no household data is exposed.
  // The receiving household keeps its existing default destination for new items.
  await ctx.db
    .insert(householdCatalogs)
    .values({ householdId: target.id, catalogId: ctx.identity.catalogId, accessRole: input.role })
    .onConflictDoUpdate({
      target: [householdCatalogs.householdId, householdCatalogs.catalogId],
      set: { accessRole: input.role },
    });
  return { household_id: target.id, name: target.name, role: input.role };
}

export async function listHouseholdSharing(ctx: AppContext) {
  const available = (await userCatalogs(ctx)).filter((item) =>
    item.household_ids.includes(ctx.identity.householdId),
  );
  const ownedIds = available.filter((item) => item.role === "owner").map((item) => item.id);
  const shared = ownedIds.length
    ? await ctx.db
        .select({
          catalog_id: householdCatalogs.catalogId,
          household_id: households.id,
          name: households.name,
          role: householdCatalogs.accessRole,
        })
        .from(householdCatalogs)
        .innerJoin(households, eq(households.id, householdCatalogs.householdId))
        .where(inArray(householdCatalogs.catalogId, ownedIds))
        .orderBy(asc(households.name))
    : [];
  return {
    collections: available,
    shared_households: shared.filter((item) => item.household_id !== ctx.identity.householdId),
  };
}

export async function setHouseholdDefault(ctx: AppContext, catalogId: number) {
  if (!["owner", "admin"].includes(ctx.identity.role))
    throw new AppError("FORBIDDEN", "Household administrator permission required");
  const catalog = await householdSelectedCatalog(ctx, catalogId);
  requireCatalogEditor(catalog);
  await ctx.db.batch([
    ctx.db
      .update(householdCatalogs)
      .set({ isDefault: false })
      .where(eq(householdCatalogs.householdId, ctx.identity.householdId)),
    ctx.db
      .update(householdCatalogs)
      .set({ isDefault: true })
      .where(
        and(
          eq(householdCatalogs.householdId, ctx.identity.householdId),
          eq(householdCatalogs.catalogId, catalogId),
        ),
      ),
  ]);
  return { household_id: ctx.identity.householdId, catalog_id: catalogId };
}
