import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { mealPlanInputSchema, type MealPlanInput } from "../../features/meal-plan/schema";
import {
  createMealPlanItem,
  deleteMealPlanItem,
  getMealPlanItem,
  listMealPlan,
  updateMealPlanItem,
} from "../../features/meal-plan/service";
import type { SessionContext } from "../context";
import {
  mutationAnnotations,
  readOnlyAnnotations,
  registerHouseholdTool,
  toolResult,
} from "./shared";

const mealPlanItemID = z.object({ meal_plan_item_id: z.number().int().positive() });
export function registerMealPlanTools(server: McpServer, context: SessionContext) {
  registerHouseholdTool(
    server,
    context,
    "list_meal_plan",
    {
      annotations: readOnlyAnnotations,
      description: "List planned meals in the specified household.",
      inputSchema: {
        from_date: z.string().nullable().optional(),
        to_date: z.string().nullable().optional(),
      },
    },
    async (ctx, { from_date, to_date }) =>
      toolResult(
        await listMealPlan(ctx, { from_date: from_date ?? null, to_date: to_date ?? null }),
      ),
  );

  registerHouseholdTool(
    server,
    context,
    "get_meal_plan_item",
    {
      annotations: readOnlyAnnotations,
      description: "Get one planned meal from the specified household by ID.",
      inputSchema: mealPlanItemID,
    },
    async (ctx, { meal_plan_item_id }) => toolResult(await getMealPlanItem(ctx, meal_plan_item_id)),
  );

  registerHouseholdTool(
    server,
    context,
    "create_meal_plan_item",
    {
      annotations: mutationAnnotations,
      description: "Assign a household recipe to a date and breakfast, lunch, or dinner slot.",
      inputSchema: mealPlanInputSchema,
    },
    async (ctx, input) => toolResult(await createMealPlanItem(ctx, input)),
  );

  registerHouseholdTool(
    server,
    context,
    "update_meal_plan_item",
    {
      annotations: mutationAnnotations,
      description:
        "Update the date, slot, recipe, servings, or note. Occupied slots are rejected unless explicitly replacing via replace_item_id and its latest replace_updated_at.",
      inputSchema: mealPlanItemID.extend({
        planned_date: z.string().optional(),
        meal_slot: z.string().optional(),
        recipe_id: z.number().int().positive().optional(),
        servings: z.number().positive().optional(),
        note: z.string().nullable().optional(),
        replace_item_id: mealPlanInputSchema.shape.replace_item_id,
        replace_updated_at: mealPlanInputSchema.shape.replace_updated_at,
      }),
    },
    async (ctx, input) => {
      const current = await getMealPlanItem(ctx, input.meal_plan_item_id);
      const updatedInput: MealPlanInput = {
        replace_item_id: input.replace_item_id,
        replace_updated_at: input.replace_updated_at,
        planned_date: input.planned_date ?? current.planned_date,
        meal_slot: input.meal_slot ?? current.meal_slot,
        recipe_id: input.recipe_id ?? current.recipe_id,
        servings: input.servings ?? current.servings,
        note: input.note === undefined ? current.note : input.note,
      };
      return toolResult(await updateMealPlanItem(ctx, current.id, updatedInput));
    },
  );

  registerHouseholdTool(
    server,
    context,
    "delete_meal_plan_item",
    {
      annotations: mutationAnnotations,
      description: "Remove a planned meal from the specified household.",
      inputSchema: mealPlanItemID,
    },
    async (ctx, { meal_plan_item_id }) => {
      await deleteMealPlanItem(ctx, meal_plan_item_id);
      return toolResult({ deleted: true, meal_plan_item_id });
    },
  );
}
