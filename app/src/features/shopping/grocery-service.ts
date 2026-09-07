import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { AppError, type AppContext } from "../../server/context";
import {
  inventoryItems,
  mealPlanItems,
  products,
  recipeIngredients,
  recipes,
  shoppingListItems,
  shoppingLists,
  units,
} from "../../server/db/schema";
import { normalizeIsoDate } from "../../server/validation";
import {
  groceryPreviewInputSchema,
  type GroceryApplyInput,
  type GroceryPreviewInput,
} from "./grocery-schema";
import { ensureGroceryList } from "./service";

export type GroceryPreviewRow = {
  product_id: number;
  product_name: string;
  unit_code: string;
  required: number;
  inventory: number;
  on_list: number;
  to_add: number;
};

const rounded = (value: number) => Math.round(value * 1e6) / 1e6;

export async function previewGroceries(ctx: AppContext, input: GroceryPreviewInput) {
  const options = groceryPreviewInputSchema.parse(input);
  options.from_date = normalizeIsoDate(options.from_date, "from date");
  options.to_date = normalizeIsoDate(options.to_date, "to date");
  if (options.from_date > options.to_date)
    throw new AppError("BAD_REQUEST", "from date must not be after to date");
  if ((Date.parse(options.to_date) - Date.parse(options.from_date)) / 86_400_000 > 30) {
    throw new AppError("BAD_REQUEST", "choose at most 31 days of meals");
  }
  await ensureGroceryList(ctx);
  const householdID = ctx.identity.householdId;
  // One D1 batch provides a consistent snapshot for all preview inputs.
  const [planned, ingredients, stock, shopping, unitRows, lists] = await ctx.db.batch([
    ctx.db
      .select()
      .from(mealPlanItems)
      .where(
        and(
          eq(mealPlanItems.householdId, householdID),
          gte(mealPlanItems.plannedDate, options.from_date),
          lte(mealPlanItems.plannedDate, options.to_date),
        ),
      )
      .orderBy(asc(mealPlanItems.id)),
    ctx.db
      .select({
        ingredient: {
          recipeId: recipeIngredients.recipeId,
          quantityValue: recipeIngredients.quantityValue,
          unitCode: recipeIngredients.unitCode,
          optional: recipeIngredients.optional,
        },
        recipe: {
          id: sql<number>`${recipes.id}`.as("recipe_identity"),
          name: sql<string>`${recipes.name}`.as("recipe_name"),
          servings: recipes.servings,
        },
        product: { id: products.id, name: products.name, archivedAt: products.archivedAt },
      })
      .from(recipeIngredients)
      .innerJoin(recipes, eq(recipes.id, recipeIngredients.recipeId))
      .innerJoin(products, eq(products.id, recipeIngredients.productId))
      .where(
        and(
          eq(recipes.householdId, householdID),
          eq(products.householdId, householdID),
          inArray(
            recipes.id,
            ctx.db
              .select({ id: mealPlanItems.recipeId })
              .from(mealPlanItems)
              .where(
                and(
                  eq(mealPlanItems.householdId, householdID),
                  gte(mealPlanItems.plannedDate, options.from_date),
                  lte(mealPlanItems.plannedDate, options.to_date),
                ),
              ),
          ),
        ),
      )
      .orderBy(asc(recipeIngredients.id)),
    ctx.db
      .select()
      .from(inventoryItems)
      .where(eq(inventoryItems.householdId, householdID))
      .orderBy(asc(inventoryItems.id)),
    ctx.db
      .select({ item: shoppingListItems })
      .from(shoppingListItems)
      .innerJoin(shoppingLists, eq(shoppingLists.id, shoppingListItems.shoppingListId))
      .where(
        and(
          eq(shoppingLists.householdId, householdID),
          eq(shoppingLists.systemKey, "grocery"),
          isNull(shoppingListItems.checkedAt),
        ),
      )
      .orderBy(asc(shoppingListItems.id)),
    ctx.db.select().from(units).orderBy(asc(units.code)),
    ctx.db
      .select()
      .from(shoppingLists)
      .where(
        and(eq(shoppingLists.householdId, householdID), eq(shoppingLists.systemKey, "grocery")),
      ),
  ]);
  const list = lists[0];
  if (!list) throw new AppError("NOT_FOUND", "Grocery list not found");
  const unitMap = new Map(unitRows.map((unit) => [unit.code, unit]));
  const warnings = new Set<string>();
  const groups = new Map<string, GroceryPreviewRow>();
  for (const meal of planned) {
    const mealIngredients = ingredients.filter(({ recipe }) => recipe.id === meal.recipeId);
    if (!mealIngredients.length)
      warnings.add(`A meal on ${meal.plannedDate} has no ingredients recorded.`);
    for (const { ingredient, recipe, product } of mealIngredients) {
      const label = `${product.name} (${recipe.name})`;
      if (ingredient.optional && !options.include_optional) {
        warnings.add(`${label}: optional ingredient excluded.`);
        continue;
      }
      if (product.archivedAt) {
        warnings.add(`${label}: archived product excluded.`);
        continue;
      }
      const unit = ingredient.unitCode ? unitMap.get(ingredient.unitCode) : undefined;
      if (ingredient.quantityValue === null || !unit) {
        warnings.add(`${label}: amount unspecified; add it manually if needed.`);
        continue;
      }
      const key = `${product.id}:${unit.dimension}`;
      let row = groups.get(key);
      if (!row) {
        row = {
          product_id: product.id,
          product_name: product.name,
          unit_code: unit.code,
          required: 0,
          inventory: 0,
          on_list: 0,
          to_add: 0,
        };
        groups.set(key, row);
      }
      row.required +=
        (ingredient.quantityValue * (meal.servings / recipe.servings) * unit.baseMultiplier) /
        unitMap.get(row.unit_code)!.baseMultiplier;
    }
  }
  // Only stock that lasts through the selected range is counted. This avoids
  // allocating a soon-expiring lot to a later meal without lot scheduling.
  for (const row of groups.values()) {
    const unit = unitMap.get(row.unit_code)!;
    if (options.subtract_inventory) {
      for (const item of stock.filter(
        (candidate) => candidate.productId === row.product_id && candidate.quantityValue > 0,
      )) {
        if (item.expirationDate && item.expirationDate < options.to_date) {
          warnings.add(
            `${row.product_name}: stock expiring before the end of this range was excluded.`,
          );
          continue;
        }
        const stockUnit = unitMap.get(item.unitCode)!;
        if (stockUnit.dimension !== unit.dimension) {
          warnings.add(
            `${row.product_name}: inventory in ${item.unitCode} cannot be converted to ${row.unit_code}.`,
          );
          continue;
        }
        row.inventory += (item.quantityValue * stockUnit.baseMultiplier) / unit.baseMultiplier;
      }
    }
    for (const { item } of shopping.filter(
      ({ item: candidate }) => candidate.productId === row.product_id,
    )) {
      const shoppingUnit = unitMap.get(item.unitCode)!;
      if (shoppingUnit.dimension !== unit.dimension) {
        warnings.add(
          `${row.product_name}: Grocery items in ${item.unitCode} cannot be converted to ${row.unit_code}.`,
        );
        continue;
      }
      row.on_list += (item.quantityValue * shoppingUnit.baseMultiplier) / unit.baseMultiplier;
    }
    if (
      [...groups.values()].some(
        (other) => other.product_id === row.product_id && other.unit_code !== row.unit_code,
      )
    ) {
      warnings.add(`${row.product_name}: incompatible recipe units are kept separate.`);
    }
    row.required = rounded(row.required);
    row.inventory = rounded(row.inventory);
    row.on_list = rounded(row.on_list);
    row.to_add = rounded(Math.max(0, row.required - row.inventory - row.on_list));
    if (Object.values(row).some((value) => typeof value === "number" && !Number.isFinite(value))) {
      throw new AppError("BAD_REQUEST", "ingredient quantities are too large to calculate");
    }
  }
  const rows = [...groups.values()];
  rows.sort(
    (a, b) =>
      a.product_name.localeCompare(b.product_name) || a.unit_code.localeCompare(b.unit_code),
  );
  if (rows.length > 100)
    throw new AppError("BAD_REQUEST", "too many ingredients; choose a shorter date range");
  const sortedWarnings = [...warnings];
  sortedWarnings.sort();
  const preview = {
    ...options,
    household_id: householdID,
    shopping_list_id: list.id,
    meal_count: planned.length,
    rows,
    warnings: sortedWarnings,
  };
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(preview)),
  );
  const preview_token = [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return { ...preview, preview_token };
}

export async function applyGroceries(ctx: AppContext, input: GroceryApplyInput) {
  const preview = await previewGroceries(ctx, input);
  if (input.preview_token !== preview.preview_token) {
    throw new AppError(
      "CONFLICT",
      "The meal plan, inventory, or Grocery list changed. Build a new preview before adding items.",
    );
  }
  const unitRows = await ctx.db.select().from(units);
  const unitMap = new Map(unitRows.map((unit) => [unit.code, unit]));
  const statements = preview.rows
    .filter((row) => row.to_add > 0)
    .map((row) => {
      const unit = unitMap.get(row.unit_code)!;
      // Recheck the outstanding quantity inside each INSERT, so concurrent
      // applications of the same preview cannot add the shortfall twice.
      const outstanding = sql<number>`min(${row.to_add}, round(max(0, ${rounded(row.required - row.inventory)} - coalesce((
      select sum(s.quantity_value * u.base_multiplier / ${unit.baseMultiplier})
      from shopping_list_items s join units u on u.code = s.unit_code
      where s.shopping_list_id = ${preview.shopping_list_id} and s.product_id = ${row.product_id}
        and s.checked_at is null and u.dimension = ${unit.dimension}
    ), 0)), 6))`;
      const now = Date.now();
      return ctx.db
        .insert(shoppingListItems)
        .select(
          ctx.db
            .select({
              id: sql<number>`NULL`.as("id"),
              shoppingListId: sql<number>`${preview.shopping_list_id}`.as("shopping_list_id"),
              productId: products.id,
              quantityValue: outstanding.as("quantity_value"),
              unitCode: sql<string>`${row.unit_code}`.as("unit_code"),
              note: sql<string>`NULL`.as("note"),
              checkedAt: sql<Date>`NULL`.as("checked_at"),
              checkedByMemberId: sql<number>`NULL`.as("checked_by_member_id"),
              createdAt: sql<Date>`${now}`.as("created_at"),
              updatedAt: sql<Date>`${now}`.as("updated_at"),
            })
            .from(products)
            .where(
              and(
                eq(products.id, row.product_id),
                eq(products.householdId, ctx.identity.householdId),
                isNull(products.archivedAt),
                sql`${outstanding} > 0`,
              ),
            ),
        )
        .returning({ id: shoppingListItems.id });
    });
  const [first, ...rest] = statements;
  const results = first ? await ctx.db.batch([first, ...rest]) : [];
  return {
    shopping_list_id: preview.shopping_list_id,
    added_items: results.reduce((sum, result) => sum + result.length, 0),
  };
}

export type GroceryPreview = Awaited<ReturnType<typeof previewGroceries>>;
