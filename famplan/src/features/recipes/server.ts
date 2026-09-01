import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAppContext } from "../../server/context";
import {
  createRecipe,
  deleteRecipe,
  deleteRecipeReview,
  getRecipe,
  listRecipes,
  reviewRecipe,
  updateRecipe,
  type RecipeInput,
} from "./service";

const recipeID = z.object({ recipeID: z.number().int().positive() });
const ingredient = z.object({
  product_id: z.number().int().positive(),
  quantity_value: z.number().finite().nonnegative().nullable(),
  unit_code: z.string().nullable(),
  optional: z.boolean().default(false),
  note: z.string().nullable(),
});
const recipeInput = z.object({
  name: z.string(),
  description: z.string().nullable(),
  servings: z.number().finite().positive(),
  ingredients: z.array(ingredient),
  steps: z.array(z.object({ instruction: z.string() })),
}) satisfies z.ZodType<RecipeInput>;

export const getRecipes = createServerFn({ method: "GET" }).handler(async () => {
  return listRecipes(await getAppContext());
});

export const getRecipeByID = createServerFn({ method: "GET" })
  .validator(recipeID)
  .handler(async ({ data }) => getRecipe(await getAppContext(), data.recipeID));

export const addRecipe = createServerFn({ method: "POST" })
  .validator(recipeInput)
  .handler(async ({ data }) => createRecipe(await getAppContext(), data));

export const editRecipe = createServerFn({ method: "POST" })
  .validator(recipeID.extend(recipeInput.shape))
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
