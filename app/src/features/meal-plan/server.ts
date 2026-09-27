import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAppContext } from "../../server/context";
import { mealPlanInputSchema, mealPlanRangeSchema } from "./schema";
import {
  createMealPlanItem,
  deleteMealPlanItem,
  getMealPlanItem,
  listMealPlan,
  updateMealPlanItem,
} from "./service";

const mealPlanItemID = z.object({ mealPlanItemID: z.number().int().positive() });
export const getMealPlan = createServerFn({ method: "GET" })
  .validator(mealPlanRangeSchema)
  .handler(async ({ data }) => listMealPlan(await getAppContext(), data));

export const getMealPlanItemByID = createServerFn({ method: "GET" })
  .validator(mealPlanItemID)
  .handler(async ({ data }) => getMealPlanItem(await getAppContext(), data.mealPlanItemID));

export const addMealPlanItem = createServerFn({ method: "POST" })
  .validator(mealPlanInputSchema)
  .handler(async ({ data }) => createMealPlanItem(await getAppContext(), data));

export const editMealPlanItem = createServerFn({ method: "POST" })
  .validator(mealPlanItemID.extend(mealPlanInputSchema.shape))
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
