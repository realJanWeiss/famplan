import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAppContext } from "../../server/context";
import { recipeInputSchema } from "./schema";
import {
  createRecipe,
  deleteRecipe,
  deleteRecipeReview,
  getRecipe,
  listRecipes,
  reviewRecipe,
  updateRecipe,
} from "./service";

const recipeID = z.object({ recipeID: z.number().int().positive() });
export const getRecipes = createServerFn({ method: "GET" }).handler(async () => {
  return listRecipes(await getAppContext());
});

export const getRecipeByID = createServerFn({ method: "GET" })
  .validator(recipeID)
  .handler(async ({ data }) => getRecipe(await getAppContext(), data.recipeID));

export const addRecipe = createServerFn({ method: "POST" })
  .validator(recipeInputSchema)
  .handler(async ({ data }) => createRecipe(await getAppContext(), data));

export const editRecipe = createServerFn({ method: "POST" })
  .validator(recipeID.extend(recipeInputSchema.shape))
  .handler(async ({ data }) => {
    const { recipeID: id, ...input } = data;
    return updateRecipe(await getAppContext(), id, input);
  });

export const removeRecipe = createServerFn({ method: "POST" })
  .validator(recipeID)
  .handler(async ({ data }) => {
    await deleteRecipe(await getAppContext(), data.recipeID);
    return { deleted: true };
  });

export const saveRecipeReview = createServerFn({ method: "POST" })
  .validator(recipeID.extend({ rating: z.number().int(), comment: z.string().nullable() }))
  .handler(async ({ data }) => {
    const { recipeID: id, ...input } = data;
    return reviewRecipe(await getAppContext(), id, input);
  });

export const removeRecipeReview = createServerFn({ method: "POST" })
  .validator(recipeID)
  .handler(async ({ data }) => {
    await deleteRecipeReview(await getAppContext(), data.recipeID);
    return { deleted: true };
  });
