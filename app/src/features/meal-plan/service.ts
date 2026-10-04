import { householdRecipeScope } from "../../server/catalog-context";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { AppError, type AppContext } from "../../server/context";
import { iso } from "../../server/format";
import { mealPlanItems, recipes } from "../../server/db/schema";
import { normalizeIsoDate, normalizeOptionalText } from "../../server/validation";
import type { MealPlanInput } from "./schema";

export const MEAL_SLOTS = ["breakfast", "lunch", "dinner"] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

export type MealPlanListInput = {
  from_date?: string | null;
  to_date?: string | null;
};

export type MealPlanItem = {
  id: number;
  household_id: number;
  planned_date: string;
  meal_slot: MealSlot;
  recipe_id: number;
  recipe_name: string;
  catalog_id: number;
  servings: number;
  created_by_member_id: number | null;
  note: string | null;
  created_at: string;
  updated_at: string;
};

function normalizeSlot(value: string): MealSlot {
  const slot = value.trim().toLowerCase();
  if (!MEAL_SLOTS.includes(slot as MealSlot)) {
    throw new AppError("BAD_REQUEST", "meal slot must be breakfast, lunch, or dinner");
  }
  return slot as MealSlot;
}

function normalizeInput(input: MealPlanInput): Omit<MealPlanInput, "meal_slot"> & {
  meal_slot: MealSlot;
} {
  if (!Number.isInteger(input.recipe_id) || input.recipe_id <= 0) {
    throw new AppError("BAD_REQUEST", "recipe not found");
  }
  if (!Number.isFinite(input.servings) || input.servings <= 0) {
    throw new AppError("BAD_REQUEST", "planned servings must be greater than zero");
  }
  return {
    planned_date: normalizeIsoDate(input.planned_date, "planned date"),
    meal_slot: normalizeSlot(input.meal_slot),
    recipe_id: input.recipe_id,
    servings: input.servings,
    note: normalizeOptionalText(input.note),
  };
}

async function validateRecipe(ctx: AppContext, recipeID: number) {
  const rows = await ctx.db
    .select({ id: recipes.id })
    .from(recipes)
    .where(and(eq(recipes.id, recipeID), householdRecipeScope(ctx)))
    .limit(1);
  if (!rows[0]) throw new AppError("BAD_REQUEST", "recipe not found");
}

function mealPlanSelect() {
  return {
    id: mealPlanItems.id,
    householdId: mealPlanItems.householdId,
    plannedDate: mealPlanItems.plannedDate,
    mealSlot: mealPlanItems.mealSlot,
    recipeId: mealPlanItems.recipeId,
    recipeName: recipes.name,
    catalogId: recipes.catalogId,
    servings: mealPlanItems.servings,
    createdByMemberId: mealPlanItems.createdByMemberId,
    note: mealPlanItems.note,
    createdAt: mealPlanItems.createdAt,
    updatedAt: mealPlanItems.updatedAt,
  };
}

type MealPlanRow = {
  id: number;
  householdId: number;
  plannedDate: string;
  mealSlot: string;
  recipeId: number;
  recipeName: string;
  catalogId: number;
  servings: number;
  createdByMemberId: number | null;
  note: string | null;
  createdAt: Date | number | string;
  updatedAt: Date | number | string;
};

function toPublicMealPlanItem(row: MealPlanRow): MealPlanItem {
  return {
    id: row.id,
    household_id: row.householdId,
    planned_date: row.plannedDate,
    meal_slot: row.mealSlot as MealSlot,
    recipe_id: row.recipeId,
    recipe_name: row.recipeName,
    catalog_id: row.catalogId,
    servings: row.servings,
    created_by_member_id: row.createdByMemberId,
    note: row.note,
    created_at: iso(row.createdAt)!,
    updated_at: iso(row.updatedAt)!,
  };
}

function isUniqueConstraint(error: unknown) {
  return error instanceof Error && /unique constraint failed/i.test(error.message);
}

async function loadMealPlanItem(ctx: AppContext, itemID: number) {
  const rows = await ctx.db
    .select(mealPlanSelect())
    .from(mealPlanItems)
    .innerJoin(recipes, eq(recipes.id, mealPlanItems.recipeId))
    .where(
      and(eq(mealPlanItems.id, itemID), eq(mealPlanItems.householdId, ctx.identity.householdId)),
    )
    .limit(1);
  const row = rows[0];
  if (!row) throw new AppError("NOT_FOUND", "meal plan item not found");
  return toPublicMealPlanItem(row);
}

export async function listMealPlan(ctx: AppContext, input: MealPlanListInput = {}) {
  const fromDate = input.from_date ? normalizeIsoDate(input.from_date, "from date") : null;
  const toDate = input.to_date ? normalizeIsoDate(input.to_date, "to date") : null;
  if (fromDate && toDate && fromDate > toDate) {
    throw new AppError("BAD_REQUEST", "from date must not be after to date");
  }

  const filters = [eq(mealPlanItems.householdId, ctx.identity.householdId)];
  if (fromDate) filters.push(gte(mealPlanItems.plannedDate, fromDate));
  if (toDate) filters.push(lte(mealPlanItems.plannedDate, toDate));

  const rows = await ctx.db
    .select(mealPlanSelect())
    .from(mealPlanItems)
    .innerJoin(recipes, eq(recipes.id, mealPlanItems.recipeId))
    .where(and(...filters))
    .orderBy(
      asc(mealPlanItems.plannedDate),
      sql`CASE ${mealPlanItems.mealSlot} WHEN 'breakfast' THEN 0 WHEN 'lunch' THEN 1 WHEN 'dinner' THEN 2 END`,
      asc(mealPlanItems.id),
    );
  return { items: rows.map(toPublicMealPlanItem) };
}

export async function getMealPlanItem(ctx: AppContext, itemID: number) {
  return loadMealPlanItem(ctx, itemID);
}

export async function createMealPlanItem(ctx: AppContext, input: MealPlanInput) {
  const normalized = normalizeInput(input);
  await validateRecipe(ctx, normalized.recipe_id);
  const now = new Date();
  if (input.replace_item_id) {
    const target = await loadMealPlanItem(ctx, input.replace_item_id);
    if (
      target.planned_date !== normalized.planned_date ||
      target.meal_slot !== normalized.meal_slot ||
      !input.replace_updated_at ||
      target.updated_at !== input.replace_updated_at
    )
      throw new AppError(
        "CONFLICT",
        "The occupied slot changed. Review its current meal before replacing it.",
      );
    const changed = await ctx.db
      .update(mealPlanItems)
      .set({
        recipeId: normalized.recipe_id,
        servings: normalized.servings,
        note: normalized.note,
        updatedAt: now,
      })
      .where(
        and(
          eq(mealPlanItems.id, target.id),
          eq(mealPlanItems.householdId, ctx.identity.householdId),
          eq(mealPlanItems.updatedAt, new Date(input.replace_updated_at)),
        ),
      )
      .returning({ id: mealPlanItems.id });
    if (!changed.length)
      throw new AppError("CONFLICT", "The occupied slot changed. Review it again.");
    return loadMealPlanItem(ctx, target.id);
  }
  try {
    const rows = await ctx.db
      .insert(mealPlanItems)
      .values({
        householdId: ctx.identity.householdId,
        plannedDate: normalized.planned_date,
        mealSlot: normalized.meal_slot,
        recipeId: normalized.recipe_id,
        servings: normalized.servings,
        createdByMemberId: ctx.identity.memberId,
        note: normalized.note,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: mealPlanItems.id });
    const itemID = rows[0]?.id;
    if (!itemID) throw new Error("meal plan insert returned no row");
    return loadMealPlanItem(ctx, itemID);
  } catch (error) {
    if (isUniqueConstraint(error)) {
      throw new AppError("CONFLICT", "that meal slot already has a planned recipe");
    }
    throw error;
  }
}

export async function updateMealPlanItem(ctx: AppContext, itemID: number, input: MealPlanInput) {
  await loadMealPlanItem(ctx, itemID);
  const normalized = normalizeInput(input);
  await validateRecipe(ctx, normalized.recipe_id);
  if (input.replace_item_id && input.replace_item_id !== itemID) {
    const target = await loadMealPlanItem(ctx, input.replace_item_id);
    if (
      target.planned_date !== normalized.planned_date ||
      target.meal_slot !== normalized.meal_slot ||
      !input.replace_updated_at ||
      target.updated_at !== input.replace_updated_at
    )
      throw new AppError(
        "CONFLICT",
        "The occupied slot changed. Review its current meal before replacing it.",
      );
    try {
      await ctx.db.batch([
        ctx.db
          .delete(mealPlanItems)
          .where(
            and(
              eq(mealPlanItems.id, target.id),
              eq(mealPlanItems.householdId, ctx.identity.householdId),
              eq(mealPlanItems.updatedAt, new Date(input.replace_updated_at)),
              sql`exists (select 1 from meal_plan_items source where source.id = ${itemID} and source.household_id = ${ctx.identity.householdId})`,
            ),
          ),
        ctx.db
          .update(mealPlanItems)
          .set({
            plannedDate: normalized.planned_date,
            mealSlot: normalized.meal_slot,
            recipeId: normalized.recipe_id,
            servings: normalized.servings,
            note: normalized.note,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(mealPlanItems.id, itemID),
              eq(mealPlanItems.householdId, ctx.identity.householdId),
            ),
          ),
      ]);
    } catch (error) {
      if (isUniqueConstraint(error))
        throw new AppError("CONFLICT", "The occupied slot changed. Review it again.");
      throw error;
    }
    return loadMealPlanItem(ctx, itemID);
  }
  try {
    await ctx.db
      .update(mealPlanItems)
      .set({
        plannedDate: normalized.planned_date,
        mealSlot: normalized.meal_slot,
        recipeId: normalized.recipe_id,
        servings: normalized.servings,
        note: normalized.note,
        updatedAt: new Date(),
      })
      .where(
        and(eq(mealPlanItems.id, itemID), eq(mealPlanItems.householdId, ctx.identity.householdId)),
      );
  } catch (error) {
    if (isUniqueConstraint(error)) {
      throw new AppError("CONFLICT", "that meal slot already has a planned recipe");
    }
    throw error;
  }
  return loadMealPlanItem(ctx, itemID);
}

export async function deleteMealPlanItem(ctx: AppContext, itemID: number) {
  const rows = await ctx.db
    .delete(mealPlanItems)
    .where(
      and(eq(mealPlanItems.id, itemID), eq(mealPlanItems.householdId, ctx.identity.householdId)),
    )
    .returning({ id: mealPlanItems.id });
  if (!rows[0]) throw new AppError("NOT_FOUND", "meal plan item not found");
}
