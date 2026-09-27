import { z } from "zod";

export const mealPlanRangeSchema = z
  .object({ from_date: z.iso.date(), to_date: z.iso.date() })
  .refine(
    ({ from_date, to_date }) =>
      from_date <= to_date && Date.parse(to_date) - Date.parse(from_date) <= 30 * 86_400_000,
    "Choose an ordered date range of at most 31 days",
  );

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
