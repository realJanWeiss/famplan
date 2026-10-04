import {
  householdDefaultCatalog,
  householdItemCatalog,
  householdSelectedCatalog,
} from "../../server/catalog-context";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  getSessionContext,
  requireHouseholdContext,
  selectHouseholdContext,
} from "../../server/context";
import { recipeInputSchema } from "./schema";
import {
  createRecipe,
  deleteRecipe,
  deleteRecipeReview,
  getRecipe,
  listHouseholdRecipes,
  reviewRecipe,
  updateRecipe,
} from "./service";

const scope = { householdId: z.number().int().positive().optional() };
const recipeID = z.object({ recipeID: z.number().int().positive(), ...scope });
async function context(householdId?: number) {
  const account = await getSessionContext();
  return householdId === undefined
    ? requireHouseholdContext(account)
    : selectHouseholdContext(account, householdId);
}
export const getRecipes = createServerFn({ method: "GET" })
  .validator(z.object(scope))
  .handler(async ({ data }) => listHouseholdRecipes(await context(data.householdId)));

export const getRecipeByID = createServerFn({ method: "GET" })
  .validator(recipeID)
  .handler(async ({ data }) =>
    getRecipe(
      await householdItemCatalog(await context(data.householdId), "recipe", data.recipeID),
      data.recipeID,
    ),
  );

export const addRecipe = createServerFn({ method: "POST" })
  .validator(
    recipeInputSchema.extend({ ...scope, catalogId: z.number().int().positive().optional() }),
  )
  .handler(async ({ data }) => {
    const ctx = await context(data.householdId);
    return createRecipe(
      data.catalogId === undefined
        ? await householdDefaultCatalog(ctx)
        : await householdSelectedCatalog(ctx, data.catalogId),
      data,
    );
  });

export const editRecipe = createServerFn({ method: "POST" })
  .validator(recipeID.extend(recipeInputSchema.shape))
  .handler(async ({ data }) => {
    const { recipeID: id, householdId, ...input } = data;
    return updateRecipe(
      await householdItemCatalog(await context(householdId), "recipe", id),
      id,
      input,
    );
  });

export const removeRecipe = createServerFn({ method: "POST" })
  .validator(recipeID)
  .handler(async ({ data }) => {
    await deleteRecipe(
      await householdItemCatalog(await context(data.householdId), "recipe", data.recipeID),
      data.recipeID,
    );
    return { deleted: true };
  });

export const saveRecipeReview = createServerFn({ method: "POST" })
  .validator(recipeID.extend({ rating: z.number().int(), comment: z.string().nullable() }))
  .handler(async ({ data }) => {
    const { recipeID: id, householdId, ...input } = data;
    return reviewRecipe(
      await householdItemCatalog(await context(householdId), "recipe", id),
      id,
      input,
    );
  });

export const removeRecipeReview = createServerFn({ method: "POST" })
  .validator(recipeID)
  .handler(async ({ data }) => {
    await deleteRecipeReview(
      await householdItemCatalog(await context(data.householdId), "recipe", data.recipeID),
      data.recipeID,
    );
    return { deleted: true };
  });
