import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";

test("recipes share ordered contents and reviews across MCP and browser", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

  const productResult = toolData<{ id: number }>(
    await callTool(page.request, "create_product", {
      name: "Recipe test tomatoes",
    }),
  );
  const product = productResult;

  const created = toolData<Record<string, any>>(
    await callTool(page.request, "create_recipe", {
      name: "Family Tomato Pasta",
      servings: 4,
      ingredients: [
        { product_id: product.id, quantity_value: null, unit_code: null, optional: false },
      ],
      steps: [{ instruction: "Cook and serve." }],
    }),
  );
  expect(created).toMatchObject({
    name: "Family Tomato Pasta",
    ingredients: [{ product_id: product.id, quantity_value: null, unit_code: null }],
  });

  await page.goto("/app/recipes");
  await expect(page.getByRole("heading", { name: "Meals", exact: true })).toBeVisible();
  const recipesTab = page.getByRole("tab", { name: "Recipes" });
  const weekTab = page.getByRole("tab", { name: "This week" });
  await expect(recipesTab).toHaveAttribute("aria-selected", "true");
  await weekTab.click();
  await expect(page).toHaveURL(/\/app\/meal-plan$/);
  await expect(page.getByRole("tab", { name: "This week" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.getByRole("tab", { name: "Recipes" }).click();
  await expect(page).toHaveURL(/\/app\/recipes$/);
  await expect(page.getByText("Family Tomato Pasta", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Family Tomato Pasta", exact: true }).click();
  await page.getByText("Recipe actions", { exact: true }).click();
  await page.getByRole("button", { name: "Edit Family Tomato Pasta" }).click();
  await page.getByLabel("Recipe name").fill("Family Tomato Pasta Updated");
  await page.getByLabel("Amount", { exact: true }).fill("2");
  await page.getByRole("combobox", { name: "Unit", exact: true }).click();
  await page.getByRole("option", { name: "Gram (g)", exact: true }).click();
  await expect(page.getByLabel("Step 1", { exact: true })).toHaveValue("Cook and serve.");
  await page.getByLabel("Step 1", { exact: true }).fill("Simmer, cook and serve.");
  await page.getByRole("button", { name: "+ Create product", exact: true }).click();
  await page.getByLabel("New product name").fill("Recipe inline basil");
  await page.getByLabel("New product name").press("Enter");
  await expect(page.getByLabel("New product name")).toHaveCount(0);
  await expect(page.getByLabel("Recipe name")).toHaveValue("Family Tomato Pasta Updated");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Family Tomato Pasta Updated", { exact: true })).toBeVisible();
  await expect(page.getByText("Simmer, cook and serve.", { exact: true })).toBeVisible();
  const saved = toolData<Record<string, any>>(
    await callTool(page.request, "get_recipe", { recipe_id: created.id }),
  );
  expect(saved.ingredients[0]).toMatchObject({ quantity_value: 2, unit_code: "g" });

  await page.getByLabel("Comment").fill("The whole family loved it.");
  await page.getByRole("button", { name: "Add review" }).click();
  await expect(page.getByText("The whole family loved it.")).toBeVisible();

  await page.getByText("Recipe actions", { exact: true }).click();
  await page.getByRole("button", { name: "Delete Family Tomato Pasta Updated" }).click();
  const confirmation = page.getByRole("alertdialog", {
    name: "Delete Family Tomato Pasta Updated?",
  });
  await confirmation.getByRole("button", { name: "Cancel deletion" }).click();
  await expect(confirmation).toBeHidden();
  await page.getByRole("button", { name: "Delete Family Tomato Pasta Updated" }).click();
  await confirmation.getByRole("button", { name: "Delete recipe permanently" }).click();
  await expect(page).toHaveURL(/\/app\/recipes$/);
  await expect(
    page.getByRole("link", { name: "Family Tomato Pasta Updated", exact: true }),
  ).toHaveCount(0);
});
