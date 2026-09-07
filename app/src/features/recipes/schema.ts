import { z } from "zod";

export const recipeIngredientSchema = z.object({
  product_id: z.number().int().positive(),
  quantity_value: z.number().nonnegative().nullable().default(null),
  unit_code: z.string().nullable().default(null),
  optional: z.boolean().default(false),
  note: z.string().nullable().default(null),
});

export const recipeStepSchema = z.object({ instruction: z.string() });

export const recipeInputSchema = z.object({
  name: z.string(),
  description: z.string().nullable().default(null),
  servings: z.number().positive(),
  ingredients: z.array(recipeIngredientSchema).default([]),
  steps: z.array(recipeStepSchema).default([]),
});

export type RecipeIngredientInput = z.infer<typeof recipeIngredientSchema>;
export type RecipeStepInput = z.infer<typeof recipeStepSchema>;
export type RecipeInput = z.infer<typeof recipeInputSchema>;
