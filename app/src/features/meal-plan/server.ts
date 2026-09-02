import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAppContext } from "../../server/context";
import {
  createMealPlanItem,
  deleteMealPlanItem,
  getMealPlanItem,
  listMealPlan,
  updateMealPlanItem,
  type MealPlanInput,
} from "./service";

const mealPlanItemID = z.object({ mealPlanItemID: z.number().int().positive() });
const mealPlanInput = z.object({
  planned_date: z.string(),
  meal_slot: z.string(),
  recipe_id: z.number().int().positive(),
  servings: z.number().positive(),
  note: z.string().nullable(),
}) satisfies z.ZodType<MealPlanInput>;

export const getMealPlan = createServerFn({ method: "GET" }).handler(async () => {
  return listMealPlan(await getAppContext());
});

export const getMealPlanItemByID = createServerFn({ method: "GET" })
  .validator(mealPlanItemID)
  .handler(async ({ data }) => getMealPlanItem(await getAppContext(), data.mealPlanItemID));

export const addMealPlanItem = createServerFn({ method: "POST" })
  .validator(mealPlanInput)
  .handler(async ({ data }) => createMealPlanItem(await getAppContext(), data));

export const editMealPlanItem = createServerFn({ method: "POST" })
  .validator(mealPlanItemID.extend(mealPlanInput.shape))
  .handler(async ({ data }) => {
    const { mealPlanItemID: id, ...input } = data;
    return updateMealPlanItem(await getAppContext(), id, input);
  });

export const removeMealPlanItem = createServerFn({ method: "POST" })
  .validator(mealPlanItemID)
  .handler(async ({ data }) => {
    await deleteMealPlanItem(await getAppContext(), data.mealPlanItemID);
    return { deleted: true };
  });
