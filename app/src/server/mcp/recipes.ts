import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  recipeIngredientSchema,
  recipeInputSchema,
  recipeStepSchema,
  type RecipeInput,
} from "../../features/recipes/schema";
import {
  createRecipe,
  deleteRecipe,
  deleteRecipeReview,
  getRecipe,
  listRecipes,
  reviewRecipe,
  updateRecipe,
} from "../../features/recipes/service";
import {
  getRecipeAvailability,
  recipeAvailabilityInputSchema,
} from "../../features/recipes/availability-service";
import type { AppContext } from "../context";
import { registerTool, toolResult } from "./shared";

const recipeID = z.object({ recipe_id: z.number().int().positive() });

const recipeUpdateInput = recipeID.extend({
  name: z.string().optional(),
  description: z.string().nullable().optional(),
  servings: z.number().positive().optional(),
  ingredients: z.array(recipeIngredientSchema).nullable().optional(),
  steps: z.array(recipeStepSchema).nullable().optional(),
});

const reviewInput = recipeID.extend({
  rating: z.number().int().min(1).max(5),
  comment: z.string().nullable().optional(),
});

export function registerRecipeTools(server: McpServer, ctx: AppContext) {
  registerTool(
    server,
    "get_recipe_availability",
    {
      description:
        "Check scaled ingredient availability for a date. Returns independent missing and uncertain counts, compatible coverage, recorded units and excluded expired stock. Never converts pieces to grams. Shopping quantities do not count as physical stock.",
      inputSchema: recipeAvailabilityInputSchema,
    },
    async (input) => toolResult(await getRecipeAvailability(ctx, input)),
  );
  registerTool(
    server,
    "list_recipes",
    { description: "List recipes in the authenticated household." },
    async () => toolResult(await listRecipes(ctx)),
  );

  registerTool(
    server,
    "get_recipe",
    {
      description: "Get a recipe, its ingredients, steps, and reviews.",
      inputSchema: recipeID,
    },
    async ({ recipe_id }) => toolResult(await getRecipe(ctx, recipe_id)),
  );

  registerTool(
    server,
    "create_recipe",
    {
      description: "Create a household recipe with ordered ingredients and steps.",
      inputSchema: recipeInputSchema,
    },
    async (input) => toolResult(await createRecipe(ctx, input)),
  );

  registerTool(
    server,
    "update_recipe",
    {
      description: "Update supplied fields of a household recipe.",
      inputSchema: recipeUpdateInput,
    },
    async (input) => {
      const current = await getRecipe(ctx, input.recipe_id);
      const fullInput: RecipeInput = {
        name: input.name ?? current.name,
        description: input.description === undefined ? current.description : input.description,
        servings: input.servings ?? current.servings,
        ingredients:
          input.ingredients === undefined
            ? current.ingredients.map((item) => ({
                product_id: item.product_id,
                quantity_value: item.quantity_value,
                unit_code: item.unit_code,
                optional: item.optional,
                note: item.note,
              }))
            : input.ingredients === null
              ? []
              : input.ingredients,
        steps:
          input.steps === undefined
            ? current.steps.map((step) => ({ instruction: step.instruction }))
            : (input.steps ?? []),
      };
      return toolResult(await updateRecipe(ctx, current.id, fullInput));
    },
  );

  registerTool(
    server,
    "delete_recipe",
    {
      description: "Permanently delete a household recipe and its children.",
      inputSchema: recipeID,
    },
    async (input) => {
      const id = input.recipe_id;
      await deleteRecipe(ctx, id);
      return toolResult({ deleted: true, recipe_id: id });
    },
  );

  registerTool(
    server,
    "review_recipe",
    {
      description: "Add or update the authenticated member's 1-to-5 star review.",
      inputSchema: reviewInput,
    },
    async ({ recipe_id, rating, comment }) =>
      toolResult(await reviewRecipe(ctx, recipe_id, { rating, comment: comment ?? null })),
  );

  registerTool(
    server,
    "delete_recipe_review",
    {
      description: "Delete the authenticated member's review for a recipe.",
      inputSchema: recipeID,
    },
    async (input) => {
      const id = input.recipe_id;
      await deleteRecipeReview(ctx, id);
      return toolResult({ deleted: true, recipe_id: id });
    },
  );
}
