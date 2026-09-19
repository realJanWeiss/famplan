import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";

test("meal plans share MCP and browser behavior", async ({ page }) => {
  const hydrationErrors: string[] = [];
  page.on("pageerror", (error) => {
    if (error.message.includes("Hydration failed")) hydrationErrors.push(error.message);
  });
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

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

  await page.goto("/app/meal-plan?date=2026-09-12");
  await expect(page.getByRole("heading", { name: "Meals", exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Dinner Meal plan acceptance recipe/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Dinner Meal plan acceptance recipe/ }).click();
  await page.getByLabel("Planned date").fill("2026-09-13");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  const updated = toolData<Record<string, any>>(
    await callTool(page.request, "list_meal_plan", {
      from_date: "2026-09-13",
      to_date: "2026-09-13",
    }),
  );
  expect(updated.items).toHaveLength(1);
  expect(updated.items[0]).toMatchObject({ planned_date: "2026-09-13", servings: 3 });

  await page.getByRole("button", { name: /Dinner Meal plan acceptance recipe/ }).click();
  await page.getByRole("button", { name: "Remove planned meal" }).click();
  await expect(
    page.getByRole("button", { name: /Dinner Meal plan acceptance recipe/ }),
  ).toHaveCount(0);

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
  expect(hydrationErrors).toEqual([]);
});
