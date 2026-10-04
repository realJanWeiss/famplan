import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  type CatalogContext,
  requireCatalogEditor,
  householdRecipeScope,
} from "../../server/catalog-context";
import { AppError, type AppContext, type AuthContext } from "../../server/context";
import { cleanName, iso } from "../../server/format";
import { normalizeOptionalText } from "../../server/validation";
import type { RecipeInput } from "./schema";
import {
  products,
  recipeIngredients,
  recipeReviews,
  recipeSteps,
  recipes,
  user,
  units,
} from "../../server/db/schema";

export type Recipe = {
  id: number;
  catalog_id: number;
  name: string;
  description: string | null;
  servings: number;
  created_by_user_id: string | null;
  ingredients: Array<{
    id: number;
    recipe_id: number;
    product_id: number;
    product_name: string;
    position: number;
    quantity_value: number | null;
    unit_code: string | null;
    optional: boolean;
    note: string | null;
  }>;
  steps: Array<{ id: number; recipe_id: number; position: number; instruction: string }>;
  reviews: Array<{
    id: number;
    recipe_id: number;
    user_id: string;
    user_name: string;
    rating: number;
    comment: string | null;
    created_at: string;
    updated_at: string;
  }>;
  created_at: string;
  updated_at: string;
};

function normalizeInput(input: RecipeInput): RecipeInput {
  const name = cleanName(input.name);
  if (!name) throw new AppError("BAD_REQUEST", "recipe name must not be empty");
  if (!Number.isFinite(input.servings) || input.servings <= 0) {
    throw new AppError("BAD_REQUEST", "recipe servings must be greater than zero");
  }

  const ingredients = input.ingredients.map((ingredient) => {
    if (!Number.isInteger(ingredient.product_id) || ingredient.product_id <= 0) {
      throw new AppError("BAD_REQUEST", "ingredient product not found");
    }
    const quantity = ingredient.quantity_value;
    const unit = ingredient.unit_code?.trim().toLowerCase() || null;
    if ((quantity === null) !== (unit === null)) {
      throw new AppError("BAD_REQUEST", "ingredient quantity and unit must be provided together");
    }
    if (quantity !== null && (!Number.isFinite(quantity) || quantity < 0)) {
      throw new AppError("BAD_REQUEST", "ingredient quantity and unit must be provided together");
    }
    return {
      product_id: ingredient.product_id,
      quantity_value: quantity,
      unit_code: unit,
      optional: Boolean(ingredient.optional),
      note: normalizeOptionalText(ingredient.note),
    };
  });

  const steps = input.steps.map((step) => {
    const instruction = step.instruction.trim();
    if (!instruction) throw new AppError("BAD_REQUEST", "recipe step must not be empty");
    return { instruction };
  });

  return {
    name,
    description: normalizeOptionalText(input.description),
    servings: input.servings,
    ingredients,
    steps,
  };
}

async function validateReferences(ctx: CatalogContext, input: RecipeInput) {
  const productIDs = [...new Set(input.ingredients.map((item) => item.product_id))];
  if (productIDs.length) {
    const productRows = await ctx.db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.catalogId, ctx.identity.catalogId), inArray(products.id, productIDs)));
    if (productRows.length !== productIDs.length) {
      throw new AppError("BAD_REQUEST", "ingredient product not found");
    }
  }

  const unitCodes = [
    ...new Set(input.ingredients.flatMap((item) => (item.unit_code ? [item.unit_code] : []))),
  ];
  if (unitCodes.length) {
    const unitRows = await ctx.db
      .select({ code: units.code })
      .from(units)
      .where(inArray(units.code, unitCodes));
    if (unitRows.length !== unitCodes.length) {
      throw new AppError("BAD_REQUEST", "ingredient unit not found");
    }
  }
}

function childStatements(ctx: CatalogContext, recipeID: number, input: RecipeInput) {
  return [
    ...input.ingredients.map((ingredient, position) =>
      ctx.db.insert(recipeIngredients).values({
        recipeId: recipeID,
        productId: ingredient.product_id,
        position,
        quantityValue: ingredient.quantity_value,
        unitCode: ingredient.unit_code,
        optional: ingredient.optional,
        note: ingredient.note,
      }),
    ),
    ...input.steps.map((step, position) =>
      ctx.db
        .insert(recipeSteps)
        .values({ recipeId: recipeID, position, instruction: step.instruction }),
    ),
  ];
}

function groupByRecipe<T extends { recipe_id: number }>(rows: T[]) {
  const grouped = new Map<number, T[]>();
  for (const row of rows) {
    const items = grouped.get(row.recipe_id);
    if (items) items.push(row);
    else grouped.set(row.recipe_id, [row]);
  }
  return grouped;
}

async function loadRecipes(
  ctx: AuthContext,
  recipeID: number | undefined,
  catalogScope: ReturnType<typeof householdRecipeScope>,
): Promise<Recipe[]> {
  const scope = and(catalogScope, recipeID === undefined ? undefined : eq(recipes.id, recipeID));
  // A scoped subquery avoids one bind parameter per recipe (and D1's parameter limit).
  const visibleRecipeIDs = ctx.db.select({ id: recipes.id }).from(recipes).where(scope);
  // Read all four collections in one consistent snapshot, independent of recipe count.
  const [base, ingredients, steps, reviews] = await ctx.db.batch([
    ctx.db
      .select()
      .from(recipes)
      .where(scope)
      .orderBy(sql`lower(${recipes.name})`, asc(recipes.id)),
    ctx.db
      .select({
        id: recipeIngredients.id,
        recipeId: recipeIngredients.recipeId,
        productId: recipeIngredients.productId,
        productName: products.name,
        position: recipeIngredients.position,
        quantityValue: recipeIngredients.quantityValue,
        unitCode: recipeIngredients.unitCode,
        optional: recipeIngredients.optional,
        note: recipeIngredients.note,
      })
      .from(recipeIngredients)
      .innerJoin(products, eq(products.id, recipeIngredients.productId))
      .where(inArray(recipeIngredients.recipeId, visibleRecipeIDs))
      .orderBy(asc(recipeIngredients.position), asc(recipeIngredients.id)),
    ctx.db
      .select()
      .from(recipeSteps)
      .where(inArray(recipeSteps.recipeId, visibleRecipeIDs))
      .orderBy(asc(recipeSteps.position), asc(recipeSteps.id)),
    ctx.db
      .select({
        id: recipeReviews.id,
        recipeId: recipeReviews.recipeId,
        userId: recipeReviews.userId,
        userName: user.name,
        rating: recipeReviews.rating,
        comment: recipeReviews.comment,
        createdAt: recipeReviews.createdAt,
        updatedAt: recipeReviews.updatedAt,
      })
      .from(recipeReviews)
      .innerJoin(user, eq(user.id, recipeReviews.userId))
      .where(inArray(recipeReviews.recipeId, visibleRecipeIDs))
      .orderBy(asc(recipeReviews.id)),
  ]);

  const ingredientsByRecipe = groupByRecipe(
    ingredients.map((ingredient) => ({
      id: ingredient.id,
      recipe_id: ingredient.recipeId,
      product_id: ingredient.productId,
      product_name: ingredient.productName,
      position: ingredient.position,
      quantity_value: ingredient.quantityValue,
      unit_code: ingredient.unitCode,
      optional: ingredient.optional,
      note: ingredient.note,
    })),
  );
  const stepsByRecipe = groupByRecipe(
    steps.map((step) => ({
      id: step.id,
      recipe_id: step.recipeId,
      position: step.position,
      instruction: step.instruction,
    })),
  );
  const reviewsByRecipe = groupByRecipe(
    reviews.map((review) => ({
      id: review.id,
      recipe_id: review.recipeId,
      user_id: review.userId,
      user_name: review.userName,
      rating: review.rating,
      comment: review.comment,
      created_at: iso(review.createdAt)!,
      updated_at: iso(review.updatedAt)!,
    })),
  );
  return base.map((recipe) => ({
    id: recipe.id,
    catalog_id: recipe.catalogId,
    name: recipe.name,
    description: recipe.description,
    servings: recipe.servings,
    created_by_user_id: recipe.createdByUserId,
    ingredients: ingredientsByRecipe.get(recipe.id) ?? [],
    steps: stepsByRecipe.get(recipe.id) ?? [],
    reviews: reviewsByRecipe.get(recipe.id) ?? [],
    created_at: iso(recipe.createdAt)!,
    updated_at: iso(recipe.updatedAt)!,
  }));
}

async function loadRecipe(ctx: CatalogContext, recipeID: number): Promise<Recipe> {
  const [recipe] = await loadRecipes(ctx, recipeID, eq(recipes.catalogId, ctx.identity.catalogId));
  if (!recipe) throw new AppError("NOT_FOUND", "recipe not found");
  return recipe;
}

export async function listRecipes(ctx: CatalogContext) {
  return {
    recipes: await loadRecipes(ctx, undefined, eq(recipes.catalogId, ctx.identity.catalogId)),
  };
}

export async function getRecipe(ctx: CatalogContext, recipeID: number) {
  return loadRecipe(ctx, recipeID);
}

export async function createRecipe(ctx: CatalogContext, input: RecipeInput) {
  requireCatalogEditor(ctx);
  const normalized = normalizeInput(input);
  await validateReferences(ctx, normalized);
  const now = new Date();
  const inserted = await ctx.db
    .insert(recipes)
    .values({
      catalogId: ctx.identity.catalogId,
      name: normalized.name,
      description: normalized.description,
      servings: normalized.servings,
      createdByUserId: ctx.identity.userId,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: recipes.id });
  const recipeID = inserted[0]?.id;
  if (!recipeID) throw new Error("recipe insert returned no row");
  try {
    const statements = childStatements(ctx, recipeID, normalized);
    if (statements.length) await ctx.db.batch(statements as any);
  } catch (error) {
    await ctx.db.delete(recipes).where(eq(recipes.id, recipeID));
    throw error;
  }
  return loadRecipe(ctx, recipeID);
}

export async function updateRecipe(ctx: CatalogContext, recipeID: number, input: RecipeInput) {
  requireCatalogEditor(ctx);
  await loadRecipe(ctx, recipeID);
  const normalized = normalizeInput(input);
  await validateReferences(ctx, normalized);
  const now = new Date();
  const statements = [
    ctx.db
      .update(recipes)
      .set({
        name: normalized.name,
        description: normalized.description,
        servings: normalized.servings,
        updatedAt: now,
      })
      .where(and(eq(recipes.id, recipeID), eq(recipes.catalogId, ctx.identity.catalogId))),
    ctx.db.delete(recipeIngredients).where(eq(recipeIngredients.recipeId, recipeID)),
    ctx.db.delete(recipeSteps).where(eq(recipeSteps.recipeId, recipeID)),
    ...childStatements(ctx, recipeID, normalized),
  ];
  await ctx.db.batch(statements as any);
  return loadRecipe(ctx, recipeID);
}

export async function deleteRecipe(ctx: CatalogContext, recipeID: number) {
  requireCatalogEditor(ctx);
  const rows = await ctx.db
    .delete(recipes)
    .where(and(eq(recipes.id, recipeID), eq(recipes.catalogId, ctx.identity.catalogId)))
    .returning({ id: recipes.id });
  if (!rows[0]) throw new AppError("NOT_FOUND", "recipe not found");
}

export async function reviewRecipe(
  ctx: CatalogContext,
  recipeID: number,
  input: { rating: number; comment: string | null },
) {
  await loadRecipe(ctx, recipeID);
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    throw new AppError("BAD_REQUEST", "recipe rating must be between 1 and 5");
  }
  const now = new Date();
  const rows = await ctx.db
    .insert(recipeReviews)
    .values({
      recipeId: recipeID,
      userId: ctx.identity.userId,
      rating: input.rating,
      comment: normalizeOptionalText(input.comment),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [recipeReviews.recipeId, recipeReviews.userId],
      set: { rating: input.rating, comment: normalizeOptionalText(input.comment), updatedAt: now },
    })
    .returning({ id: recipeReviews.id });
  const reviewID = rows[0]?.id;
  if (!reviewID) throw new Error("review upsert returned no row");
  const recipe = await loadRecipe(ctx, recipeID);
  const review = recipe.reviews.find((item) => item.id === reviewID);
  if (!review) throw new Error("review could not be loaded");
  return review;
}

export async function deleteRecipeReview(ctx: CatalogContext, recipeID: number) {
  await loadRecipe(ctx, recipeID);
  const rows = await ctx.db
    .delete(recipeReviews)
    .where(and(eq(recipeReviews.recipeId, recipeID), eq(recipeReviews.userId, ctx.identity.userId)))
    .returning({ id: recipeReviews.id });
  if (!rows[0]) throw new AppError("NOT_FOUND", "recipe review not found");
}

export async function listHouseholdRecipes(ctx: AppContext) {
  return { recipes: await loadRecipes(ctx, undefined, householdRecipeScope(ctx)) };
}

export async function getHouseholdRecipe(ctx: AppContext, recipeId: number) {
  const [recipe] = await loadRecipes(ctx, recipeId, householdRecipeScope(ctx));
  if (!recipe) throw new AppError("NOT_FOUND", "recipe not found");
  return recipe;
}
