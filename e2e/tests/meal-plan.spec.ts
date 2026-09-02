import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";

test("meal plans share MCP and browser behavior", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Good to see you, Jan." })).toBeVisible();

  const recipe = toolData<{ id: number }>(
    await callTool(page.request, "create_recipe", {
      name: "Meal plan acceptance recipe",
      servings: 4,
      ingredients: [],
      steps: [],
    }),
  );
  const planned = toolData<Record<string, any>>(
    await callTool(page.request, "create_meal_plan_item", {
      planned_date: "2026-09-12",
      meal_slot: "dinner",
      recipe_id: recipe.id,
      servings: 3,
      note: "Invite grandparents",
    }),
  );
  expect(planned).toMatchObject({
    planned_date: "2026-09-12",
    meal_slot: "dinner",
    recipe_id: recipe.id,
    servings: 3,
  });

  const duplicate = await callTool(page.request, "create_meal_plan_item", {
    planned_date: "2026-09-12",
    meal_slot: "dinner",
    recipe_id: recipe.id,
    servings: 4,
  });
  expect(duplicate.result?.isError).toBe(true);

  await page.goto("/app/meal-plan");
  await expect(page.getByRole("heading", { name: "Meal plan", exact: true })).toBeVisible();
  await expect(page.getByText("Meal plan acceptance recipe", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Edit Meal plan acceptance recipe 2026-09-12 dinner" })
    .click();
  await page.getByLabel("Planned date").fill("2026-09-13");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("September 13", { exact: false })).toBeVisible();

  const updated = toolData<Record<string, any>>(
    await callTool(page.request, "list_meal_plan", {
      from_date: "2026-09-13",
      to_date: "2026-09-13",
    }),
  );
  expect(updated.items).toHaveLength(1);
  expect(updated.items[0]).toMatchObject({ planned_date: "2026-09-13", servings: 3 });

  await page
    .getByRole("button", { name: "Remove Meal plan acceptance recipe 2026-09-13 dinner" })
    .click();
  await expect(page.getByText("No meals planned yet. Add the first one above.")).toBeVisible();

  const secondPlanned = toolData<{ id: number }>(
    await callTool(page.request, "create_meal_plan_item", {
      planned_date: "2026-09-14",
      meal_slot: "lunch",
      recipe_id: recipe.id,
      servings: 4,
    }),
  );
  expect(secondPlanned.id).toBeGreaterThan(0);
  toolData(await callTool(page.request, "delete_recipe", { recipe_id: recipe.id }));
  const afterRecipeDelete = toolData<{ items: unknown[] }>(
    await callTool(page.request, "list_meal_plan", {}),
  );
  expect(afterRecipeDelete.items).toHaveLength(0);
});
