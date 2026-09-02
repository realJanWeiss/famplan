import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  createMealPlanItem,
  deleteMealPlanItem,
  getMealPlanItem,
  listMealPlan,
  updateMealPlanItem,
  type MealPlanInput,
} from "../../features/meal-plan/service";
import type { AppContext } from "../context";
import { registerTool, toolResult } from "./shared";

const mealPlanItemID = z.object({ meal_plan_item_id: z.number().int().positive() });
const mealPlanInput = z.object({
  planned_date: z.string(),
  meal_slot: z.string(),
  recipe_id: z.number().int().positive(),
  servings: z.number().positive(),
  note: z.string().nullable().default(null),
});

export function registerMealPlanTools(server: McpServer, ctx: AppContext) {
  registerTool(
    server,
    "list_meal_plan",
    {
      description: "List planned meals in the authenticated household.",
      inputSchema: {
        from_date: z.string().nullable().optional(),
        to_date: z.string().nullable().optional(),
      },
    },
    async ({ from_date, to_date }) =>
      toolResult(
        await listMealPlan(ctx, { from_date: from_date ?? null, to_date: to_date ?? null }),
      ),
  );

  registerTool(
    server,
    "get_meal_plan_item",
    {
      description: "Get one planned meal from the authenticated household by ID.",
      inputSchema: mealPlanItemID,
    },
    async ({ meal_plan_item_id }) => toolResult(await getMealPlanItem(ctx, meal_plan_item_id)),
  );

  registerTool(
    server,
    "create_meal_plan_item",
    {
      description: "Assign a household recipe to a date and breakfast, lunch, or dinner slot.",
      inputSchema: mealPlanInput,
    },
    async (input) => toolResult(await createMealPlanItem(ctx, input)),
  );

  registerTool(
    server,
    "update_meal_plan_item",
    {
      description: "Update the date, slot, recipe, servings, or note of a planned meal.",
      inputSchema: mealPlanItemID.extend({
        planned_date: z.string().optional(),
        meal_slot: z.string().optional(),
        recipe_id: z.number().int().positive().optional(),
        servings: z.number().positive().optional(),
        note: z.string().nullable().optional(),
      }),
    },
    async (input) => {
      const current = await getMealPlanItem(ctx, input.meal_plan_item_id);
      const updatedInput: MealPlanInput = {
        planned_date: input.planned_date ?? current.planned_date,
        meal_slot: input.meal_slot ?? current.meal_slot,
        recipe_id: input.recipe_id ?? current.recipe_id,
        servings: input.servings ?? current.servings,
        note: input.note === undefined ? current.note : input.note,
      };
      return toolResult(await updateMealPlanItem(ctx, current.id, updatedInput));
    },
  );

  registerTool(
    server,
    "delete_meal_plan_item",
    {
      description: "Remove a planned meal from the authenticated household.",
      inputSchema: mealPlanItemID,
    },
    async ({ meal_plan_item_id }) => {
      await deleteMealPlanItem(ctx, meal_plan_item_id);
      return toolResult({ deleted: true, meal_plan_item_id });
    },
  );
}
