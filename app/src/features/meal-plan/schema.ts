import { z } from "zod";

export const mealPlanInputSchema = z.object({
  planned_date: z.string(),
  meal_slot: z.string(),
  recipe_id: z.number().int().positive(),
  servings: z.number().positive(),
  note: z.string().nullable().default(null),
  replace_item_id: z.number().int().positive().optional(),
  replace_updated_at: z.string().optional(),
});

export type MealPlanInput = z.infer<typeof mealPlanInputSchema>;
