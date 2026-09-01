import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { AppContext } from "../../server/context";
import { AppError } from "../../server/context";
import {
  householdMembers,
  products,
  recipeIngredients,
  recipeReviews,
  recipeSteps,
  recipes,
  user,
  units,
} from "../../server/db/schema";

export type RecipeIngredientInput = {
  product_id: number;
  quantity_value: number | null;
  unit_code: string | null;
  optional: boolean;
  note: string | null;
};

export type RecipeStepInput = { instruction: string };

export type RecipeInput = {
  name: string;
  description: string | null;
  servings: number;
  ingredients: RecipeIngredientInput[];
  steps: RecipeStepInput[];
};

export type Recipe = {
  id: number;
  household_id: number;
  name: string;
  description: string | null;
  servings: number;
  created_by_member_id: number | null;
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
    member_id: number;
    member_name: string;
    rating: number;
    comment: string | null;
    created_at: string;
    updated_at: string;
  }>;
  created_at: string;
  updated_at: string;
};

function cleanName(value: string) {
  return value.trim().split(/\s+/).filter(Boolean).join(" ");
}

function optionalText(value: string | null | undefined) {
  const clean = value?.trim();
  return clean ? clean : null;
}

function iso(value: Date | number | string | null | undefined) {
  if (value === null || value === undefined) return null;
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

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
      note: optionalText(ingredient.note),
    };
  });

  const steps = input.steps.map((step) => {
    const instruction = step.instruction.trim();
    if (!instruction) throw new AppError("BAD_REQUEST", "recipe step must not be empty");
    return { instruction };
  });

  return {
    name,
    description: optionalText(input.description),
    servings: input.servings,
    ingredients,
    steps,
  };
}

async function validateReferences(ctx: AppContext, input: RecipeInput) {
  const productIDs = [...new Set(input.ingredients.map((item) => item.product_id))];
  if (productIDs.length) {
    const productRows = await ctx.db
      .select({ id: products.id })
      .from(products)
      .where(
        and(eq(products.householdId, ctx.identity.householdId), inArray(products.id, productIDs)),
      );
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

async function loadRecipe(ctx: AppContext, recipeID: number): Promise<Recipe> {
  const base = await ctx.db
    .select()
    .from(recipes)
    .where(and(eq(recipes.householdId, ctx.identity.householdId), eq(recipes.id, recipeID)))
    .limit(1);
  const recipe = base[0];
  if (!recipe) throw new AppError("NOT_FOUND", "recipe not found");

  const [ingredients, steps, reviews] = await Promise.all([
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
      .where(eq(recipeIngredients.recipeId, recipeID))
      .orderBy(asc(recipeIngredients.position), asc(recipeIngredients.id)),
    ctx.db
      .select()
      .from(recipeSteps)
      .where(eq(recipeSteps.recipeId, recipeID))
      .orderBy(asc(recipeSteps.position), asc(recipeSteps.id)),
    ctx.db
      .select({
        id: recipeReviews.id,
        recipeId: recipeReviews.recipeId,
        memberId: recipeReviews.memberId,
        memberName: user.name,
        rating: recipeReviews.rating,
        comment: recipeReviews.comment,
        createdAt: recipeReviews.createdAt,
        updatedAt: recipeReviews.updatedAt,
      })
      .from(recipeReviews)
      .innerJoin(householdMembers, eq(householdMembers.id, recipeReviews.memberId))
      .innerJoin(user, eq(user.id, householdMembers.userId))
      .where(eq(recipeReviews.recipeId, recipeID))
      .orderBy(asc(recipeReviews.id)),
  ]);

  return {
    id: recipe.id,
    household_id: recipe.householdId,
    name: recipe.name,
    description: recipe.description,
    servings: recipe.servings,
    created_by_member_id: recipe.createdByMemberId,
    ingredients: ingredients.map((ingredient) => ({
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
    steps: steps.map((step) => ({
      id: step.id,
      recipe_id: step.recipeId,
      position: step.position,
      instruction: step.instruction,
    })),
    reviews: reviews.map((review) => ({
      id: review.id,
      recipe_id: review.recipeId,
      member_id: review.memberId,
      member_name: review.memberName,
      rating: review.rating,
      comment: review.comment,
      created_at: iso(review.createdAt)!,
      updated_at: iso(review.updatedAt)!,
    })),
    created_at: iso(recipe.createdAt)!,
    updated_at: iso(recipe.updatedAt)!,
  };
}

export async function listRecipes(ctx: AppContext) {
  const rows = await ctx.db
    .select({ id: recipes.id })
    .from(recipes)
    .where(eq(recipes.householdId, ctx.identity.householdId))
    .orderBy(sql`lower(${recipes.name})`, asc(recipes.id));
  return { recipes: await Promise.all(rows.map((row) => loadRecipe(ctx, row.id))) };
}

export async function getRecipe(ctx: AppContext, recipeID: number) {
  return loadRecipe(ctx, recipeID);
}

export async function createRecipe(ctx: AppContext, input: RecipeInput) {
  const normalized = normalizeInput(input);
  await validateReferences(ctx, normalized);
  const now = new Date();
  const inserted = await ctx.db
    .insert(recipes)
    .values({
      householdId: ctx.identity.householdId,
      name: normalized.name,
      description: normalized.description,
      servings: normalized.servings,
      createdByMemberId: ctx.identity.memberId,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: recipes.id });
  const recipeID = inserted[0]?.id;
  if (!recipeID) throw new Error("recipe insert returned no row");
  try {
    const statements = [
      ...normalized.ingredients.map((ingredient, position) =>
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
      ...normalized.steps.map((step, position) =>
        ctx.db.insert(recipeSteps).values({
          recipeId: recipeID,
          position,
          instruction: step.instruction,
        }),
      ),
    ];
    if (statements.length) await ctx.db.batch(statements as any);
  } catch (error) {
    await ctx.db.delete(recipes).where(eq(recipes.id, recipeID));
    throw error;
  }
  return loadRecipe(ctx, recipeID);
}

export async function updateRecipe(ctx: AppContext, recipeID: number, input: RecipeInput) {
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
      .where(and(eq(recipes.id, recipeID), eq(recipes.householdId, ctx.identity.householdId))),
    ctx.db.delete(recipeIngredients).where(eq(recipeIngredients.recipeId, recipeID)),
    ctx.db.delete(recipeSteps).where(eq(recipeSteps.recipeId, recipeID)),
    ...normalized.ingredients.map((ingredient, position) =>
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
    ...normalized.steps.map((step, position) =>
      ctx.db
        .insert(recipeSteps)
        .values({ recipeId: recipeID, position, instruction: step.instruction }),
    ),
  ];
  await ctx.db.batch(statements as any);
  return loadRecipe(ctx, recipeID);
}

export async function deleteRecipe(ctx: AppContext, recipeID: number) {
  const rows = await ctx.db
    .delete(recipes)
    .where(and(eq(recipes.id, recipeID), eq(recipes.householdId, ctx.identity.householdId)))
    .returning({ id: recipes.id });
  if (!rows[0]) throw new AppError("NOT_FOUND", "recipe not found");
}

export async function reviewRecipe(
  ctx: AppContext,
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
      memberId: ctx.identity.memberId,
      rating: input.rating,
      comment: optionalText(input.comment),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [recipeReviews.recipeId, recipeReviews.memberId],
      set: { rating: input.rating, comment: optionalText(input.comment), updatedAt: now },
    })
    .returning({ id: recipeReviews.id });
  const reviewID = rows[0]?.id;
  if (!reviewID) throw new Error("review upsert returned no row");
  const recipe = await loadRecipe(ctx, recipeID);
  const review = recipe.reviews.find((item) => item.id === reviewID);
  if (!review) throw new Error("review could not be loaded");
  return review;
}

export async function deleteRecipeReview(ctx: AppContext, recipeID: number) {
  await loadRecipe(ctx, recipeID);
  const rows = await ctx.db
    .delete(recipeReviews)
    .where(
      and(eq(recipeReviews.recipeId, recipeID), eq(recipeReviews.memberId, ctx.identity.memberId)),
    )
    .returning({ id: recipeReviews.id });
  if (!rows[0]) throw new AppError("NOT_FOUND", "recipe review not found");
}
