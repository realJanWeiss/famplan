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
import type { SessionContext } from "../context";
import {
  additiveAnnotations,
  mutationAnnotations,
  readOnlyAnnotations,
  registerHouseholdTool,
  registerCatalogTool,
  toolResult,
} from "./shared";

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

export function registerRecipeTools(server: McpServer, context: SessionContext) {
  registerHouseholdTool(
    server,
    context,
    "get_recipe_availability",
    {
      annotations: readOnlyAnnotations,
      description:
        "Check scaled ingredient availability for a date. Returns independent missing and uncertain counts, compatible coverage, recorded units and excluded expired stock. Never converts pieces to grams. Shopping quantities do not count as physical stock.",
      inputSchema: recipeAvailabilityInputSchema,
    },
    async (ctx, input) => toolResult(await getRecipeAvailability(ctx, input)),
  );
  registerCatalogTool(
    server,
    context,
    "list_recipes",
    {
      annotations: readOnlyAnnotations,
      description: "List recipes in the specified catalog.",
    },
    async (ctx) => toolResult(await listRecipes(ctx)),
  );

  registerCatalogTool(
    server,
    context,
    "get_recipe",
    {
      annotations: readOnlyAnnotations,
      description: "Get a recipe, its ingredients, steps, and reviews.",
      inputSchema: recipeID,
    },
    async (ctx, { recipe_id }) => toolResult(await getRecipe(ctx, recipe_id)),
  );

  registerCatalogTool(
    server,
    context,
    "create_recipe",
    {
      annotations: additiveAnnotations,
      description: "Create a catalog recipe with ordered ingredients and steps.",
      inputSchema: recipeInputSchema,
    },
    async (ctx, input) => toolResult(await createRecipe(ctx, input)),
  );

  registerCatalogTool(
    server,
    context,
    "update_recipe",
    {
      annotations: mutationAnnotations,
      description: "Update supplied fields of a catalog recipe.",
      inputSchema: recipeUpdateInput,
    },
    async (ctx, input) => {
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

  registerCatalogTool(
    server,
    context,
    "delete_recipe",
    {
      annotations: mutationAnnotations,
      description: "Permanently delete a catalog recipe and its children.",
      inputSchema: recipeID,
    },
    async (ctx, input) => {
      const id = input.recipe_id;
      await deleteRecipe(ctx, id);
      return toolResult({ deleted: true, recipe_id: id });
    },
  );

  registerCatalogTool(
    server,
    context,
    "review_recipe",
    {
      annotations: mutationAnnotations,
      description: "Add or update the authenticated user's 1-to-5 star review.",
      inputSchema: reviewInput,
    },
    async (ctx, { recipe_id, rating, comment }) =>
      toolResult(await reviewRecipe(ctx, recipe_id, { rating, comment: comment ?? null })),
  );

  registerCatalogTool(
    server,
    context,
    "delete_recipe_review",
    {
      annotations: mutationAnnotations,
      description: "Delete the authenticated user's review for a recipe.",
      inputSchema: recipeID,
    },
    async (ctx, input) => {
      const id = input.recipe_id;
      await deleteRecipeReview(ctx, id);
      return toolResult({ deleted: true, recipe_id: id });
    },
  );
}
