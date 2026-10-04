import { householdProductScope, householdRecipeScope } from "../../server/catalog-context";
import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { AppError, type AppContext } from "../../server/context";
import {
  groceryOperations,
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
  groceryApplyInputSchema,
  groceryPreviewInputSchema,
  type GroceryApplyInput,
  type GroceryPreviewInput,
} from "./grocery-schema";
import {
  ingredientAvailability,
  convertQuantity,
  roundQuantity as rounded,
  type IngredientRequirement,
} from "../products/quantity";
import { ensureGroceryList } from "./service";

export type GroceryPreviewRow = {
  row_key: string;
  product_id: number;
  product_name: string;
  unit_code: string | null;
  required: number | null;
  inventory: number;
  on_list: number;
  to_add: number;
  needs_review: boolean;
  archived: boolean;
  recorded_stock: Array<{ quantity: number; unit_code: string; expiration_date: string | null }>;
  incompatible_stock: Array<{ quantity: number; unit_code: string }>;
  incompatible_shopping: Array<{ quantity: number; unit_code: string }>;
};

async function buildGroceryPreview(ctx: AppContext, input: GroceryPreviewInput) {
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
          id: sql<number>`${recipeIngredients.id}`.as("ingredient_identity"),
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
          householdRecipeScope(ctx),
          householdProductScope(ctx),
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
  const warnings = new Set<string>();
  const requirements: IngredientRequirement[] = [];
  for (const meal of planned) {
    const mealIngredients = ingredients.filter(({ recipe }) => recipe.id === meal.recipeId);
    if (!mealIngredients.length)
      warnings.add(`A meal on ${meal.plannedDate} has no ingredients recorded.`);
    for (const { ingredient, recipe, product } of mealIngredients) {
      if (ingredient.optional && !options.include_optional) {
        warnings.add(`${product.name}: optional ingredient excluded.`);
        continue;
      }
      requirements.push({
        productId: product.id,
        productName: product.name,
        quantity:
          ingredient.quantityValue === null
            ? null
            : (ingredient.quantityValue * meal.servings) / recipe.servings,
        unitCode: ingredient.unitCode,
        archived: Boolean(product.archivedAt),
      });
    }
  }
  const availability = ingredientAvailability(
    requirements,
    options.subtract_inventory
      ? stock.map((item) => ({
          productId: item.productId,
          quantity: item.quantityValue,
          unitCode: item.unitCode,
          expirationDate: item.expirationDate,
        }))
      : [],
    unitRows,
    options.to_date,
    true,
  );
  const rows: GroceryPreviewRow[] = availability.map((row) => {
    let onList = 0;
    const incompatibleShopping: GroceryPreviewRow["incompatible_shopping"] = [];
    for (const { item } of shopping.filter(
      ({ item: candidate }) => candidate.productId === row.productId,
    )) {
      const amount = row.unitCode
        ? convertQuantity(item.quantityValue, item.unitCode, row.unitCode, unitRows)
        : null;
      if (amount === null)
        incompatibleShopping.push({ quantity: item.quantityValue, unit_code: item.unitCode });
      else onList = rounded(onList + amount);
    }
    if (row.excluded.length)
      warnings.add(`${row.productName}: stock expiring before the end of this range was excluded.`);
    if (row.archived)
      warnings.add(`${row.productName}: archived product; restore it before buying.`);
    const remaining =
      row.required === null ? 0 : rounded(Math.max(0, row.required - row.comparable - onList));
    if (!Number.isFinite(remaining) || (row.required !== null && !Number.isFinite(row.required)))
      throw new AppError("BAD_REQUEST", "ingredient quantities are too large to calculate");
    return {
      row_key: row.key,
      product_id: row.productId,
      product_name: row.productName,
      unit_code: row.unitCode,
      required: row.required,
      inventory: row.comparable,
      on_list: onList,
      to_add: remaining,
      needs_review:
        row.required === null ||
        row.archived ||
        (remaining > 0 && (row.incompatible.length > 0 || incompatibleShopping.length > 0)),
      archived: row.archived,
      recorded_stock: row.stock.map((item) => ({
        quantity: item.quantity,
        unit_code: item.unitCode,
        expiration_date: item.expirationDate,
      })),
      incompatible_stock: row.incompatible.map((item) => ({
        quantity: item.quantity,
        unit_code: item.unitCode,
      })),
      incompatible_shopping: incompatibleShopping,
    };
  });
  rows.sort(
    (a, b) => a.product_name.localeCompare(b.product_name) || a.row_key.localeCompare(b.row_key),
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
    new TextEncoder().encode(
      JSON.stringify({ preview, planned, ingredients, stock, shopping, unitRows }),
    ),
  );
  const preview_token = [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  // JSON snapshots keep this atomic guard below D1's parameter limit even for
  // a full month of meals and many separate stock batches.
  const guards = [
    sql`(select count(*) from inventory_items where household_id = ${householdID}) = ${stock.length}`,
    sql`(select count(*) from meal_plan_items where household_id = ${householdID} and planned_date between ${options.from_date} and ${options.to_date}) = ${planned.length}`,
    sql`(select count(*) from shopping_list_items where shopping_list_id = ${list.id} and checked_at is null) = ${shopping.length}`,
    sql`(select count(*) from recipe_ingredients where recipe_id in (select recipe_id from meal_plan_items where household_id = ${householdID} and planned_date between ${options.from_date} and ${options.to_date})) = ${ingredients.length}`,
    sql`not exists (select 1 from json_each(${JSON.stringify(stock.map((item) => [item.id, item.productId, item.quantityValue, item.unitCode, item.expirationDate, item.updatedAt.getTime()]))}) j where not exists (select 1 from inventory_items i where i.id = json_extract(j.value,'$[0]') and i.product_id = json_extract(j.value,'$[1]') and i.quantity_value = json_extract(j.value,'$[2]') and i.unit_code = json_extract(j.value,'$[3]') and i.expiration_date is json_extract(j.value,'$[4]') and i.updated_at = json_extract(j.value,'$[5]')))`,
    sql`not exists (select 1 from json_each(${JSON.stringify(planned.map((item) => [item.id, item.recipeId, item.servings, item.plannedDate, item.mealSlot, item.updatedAt.getTime()]))}) j where not exists (select 1 from meal_plan_items m where m.id = json_extract(j.value,'$[0]') and m.recipe_id = json_extract(j.value,'$[1]') and m.servings = json_extract(j.value,'$[2]') and m.planned_date = json_extract(j.value,'$[3]') and m.meal_slot = json_extract(j.value,'$[4]') and m.updated_at = json_extract(j.value,'$[5]')))`,
    sql`not exists (select 1 from json_each(${JSON.stringify(shopping.map(({ item }) => [item.id, item.productId, item.quantityValue, item.unitCode, item.updatedAt.getTime()]))}) j where not exists (select 1 from shopping_list_items s where s.id = json_extract(j.value,'$[0]') and s.product_id = json_extract(j.value,'$[1]') and s.quantity_value = json_extract(j.value,'$[2]') and s.unit_code = json_extract(j.value,'$[3]') and s.updated_at = json_extract(j.value,'$[4]') and s.checked_at is null))`,
    sql`not exists (select 1 from json_each(${JSON.stringify(ingredients.map(({ ingredient, recipe, product }) => [ingredient.id, ingredient.quantityValue, ingredient.unitCode, ingredient.optional ? 1 : 0, product.id, recipe.servings, product.archivedAt?.getTime() ?? null]))}) j where not exists (select 1 from recipe_ingredients ri join recipes r on r.id = ri.recipe_id join products p on p.id = ri.product_id where ri.id = json_extract(j.value,'$[0]') and ri.quantity_value is json_extract(j.value,'$[1]') and ri.unit_code is json_extract(j.value,'$[2]') and ri.optional = json_extract(j.value,'$[3]') and ri.product_id = json_extract(j.value,'$[4]') and r.servings = json_extract(j.value,'$[5]') and p.archived_at is json_extract(j.value,'$[6]')))`,
  ];
  return { preview: { ...preview, preview_token }, snapshotGuard: and(...guards)! };
}

export async function previewGroceries(ctx: AppContext, input: GroceryPreviewInput) {
  return (await buildGroceryPreview(ctx, input)).preview;
}

export async function applyGroceries(ctx: AppContext, rawInput: GroceryApplyInput) {
  const input = groceryApplyInputSchema.parse(rawInput);
  const decisions = [...input.decisions];
  decisions.sort((a, b) => a.row_key.localeCompare(b.row_key));
  if (new Set(decisions.map((row) => row.row_key)).size !== decisions.length)
    throw new AppError("BAD_REQUEST", "Each ingredient needs one decision.");
  const decisionsJson = JSON.stringify(decisions);
  const previous = await ctx.db
    .select()
    .from(groceryOperations)
    .where(
      and(
        eq(groceryOperations.householdId, ctx.identity.householdId),
        eq(groceryOperations.previewToken, input.preview_token),
      ),
    )
    .limit(1);
  if (previous[0]) {
    if (previous[0].decisionsJson !== decisionsJson)
      throw new AppError("CONFLICT", "This review was already applied with different choices.");
    return { shopping_list_id: previous[0].shoppingListId, added_items: 0, already_applied: true };
  }
  const { preview, snapshotGuard } = await buildGroceryPreview(ctx, input);
  if (input.preview_token !== preview.preview_token)
    throw new AppError(
      "CONFLICT",
      "The meal plan, inventory, or Grocery list changed. Build a new preview and review again.",
    );
  if (
    decisions.some(
      (decision) =>
        !preview.rows.some((row) => row.row_key === decision.row_key && row.needs_review),
    )
  )
    throw new AppError("BAD_REQUEST", "A decision no longer matches this review.");
  const unitRows = await ctx.db.select().from(units);
  const additions = preview.rows.flatMap((row) => {
    const choice = decisions.find((decision) => decision.row_key === row.row_key);
    if (row.needs_review && !choice)
      throw new AppError("BAD_REQUEST", `Choose what to buy for ${row.product_name}.`);
    if (choice?.action === "skip") return [];
    if (row.archived)
      throw new AppError("BAD_REQUEST", `Restore ${row.product_name} before buying it.`);
    if (choice?.action === "manual") {
      if (!unitRows.some((unit) => unit.code === choice.unit_code))
        throw new AppError("BAD_REQUEST", "Unknown purchase unit.");
      return [{ ...row, quantity: choice.quantity, unit: choice.unit_code }];
    }
    if (row.required === null || !row.unit_code)
      throw new AppError("BAD_REQUEST", `Enter an amount for ${row.product_name}.`);
    return row.to_add > 0 ? [{ ...row, quantity: row.to_add, unit: row.unit_code }] : [];
  });
  const operationId = crypto.randomUUID();
  const now = new Date();
  // The unique review receipt and every addition share one atomic D1 batch.
  // Only the winner's UUID can insert rows, including incompatible manual amounts.
  const claim = ctx.db
    .insert(groceryOperations)
    .select(
      ctx.db
        .select({
          id: sql<string>`${operationId}`.as("id"),
          householdId: sql<number>`${ctx.identity.householdId}`.as("household_id"),
          previewToken: sql<string>`${input.preview_token}`.as("preview_token"),
          decisionsJson: sql<string>`${decisionsJson}`.as("decisions_json"),
          shoppingListId: sql<number>`${preview.shopping_list_id}`.as("shopping_list_id"),
          createdAt: sql<Date>`${now.getTime()}`.as("created_at"),
        })
        .from(shoppingLists)
        .where(
          and(
            eq(shoppingLists.id, preview.shopping_list_id),
            eq(shoppingLists.householdId, ctx.identity.householdId),
            snapshotGuard,
          ),
        ),
    )
    .onConflictDoNothing()
    .returning({ id: groceryOperations.id });
  const writes = additions.map((row) =>
    ctx.db
      .insert(shoppingListItems)
      .select(
        ctx.db
          .select({
            id: sql<number>`NULL`.as("id"),
            shoppingListId: sql<number>`${preview.shopping_list_id}`.as("shopping_list_id"),
            productId: products.id,
            quantityValue: sql<number>`${row.quantity}`.as("quantity_value"),
            unitCode: sql<string>`${row.unit}`.as("unit_code"),
            note: sql<string>`NULL`.as("note"),
            revision: sql<number>`0`.as("revision"),
            checkedAt: sql<Date>`NULL`.as("checked_at"),
            checkedByMemberId: sql<number>`NULL`.as("checked_by_member_id"),
            createdAt: sql<Date>`${now.getTime()}`.as("created_at"),
            updatedAt: sql<Date>`${now.getTime()}`.as("updated_at"),
          })
          .from(products)
          .where(
            and(
              eq(products.id, row.product_id),
              householdProductScope(ctx),
              isNull(products.archivedAt),
              sql`exists (select 1 from grocery_operations where id = ${operationId})`,
            ),
          ),
      )
      .returning({ id: shoppingListItems.id }),
  );
  const results = await ctx.db.batch([claim, ...writes]);
  if (!results[0].length) {
    const winner = await ctx.db
      .select()
      .from(groceryOperations)
      .where(
        and(
          eq(groceryOperations.householdId, ctx.identity.householdId),
          eq(groceryOperations.previewToken, input.preview_token),
        ),
      )
      .limit(1);
    if (!winner[0])
      throw new AppError(
        "CONFLICT",
        "The grocery snapshot changed while applying. Build a fresh review.",
      );
    if (winner[0].decisionsJson !== decisionsJson)
      throw new AppError("CONFLICT", "This review was already applied with different choices.");
  }
  return {
    shopping_list_id: preview.shopping_list_id,
    added_items: results.slice(1).reduce((sum, result) => sum + result.length, 0),
    already_applied: !results[0].length,
  };
}

export type GroceryPreview = Awaited<ReturnType<typeof previewGroceries>>;
