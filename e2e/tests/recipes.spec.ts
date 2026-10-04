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
  await page
    .getByRole("combobox", { name: "Ingredient 1", exact: true })
    .fill("Recipe inline basil");
  await page.getByLabel("Recipe name").click();
  await expect(page.getByRole("combobox", { name: "Ingredient 1", exact: true })).toHaveValue(
    "Recipe inline basil",
  );
  const beforeSave = toolData<{ products: Array<{ name: string }> }>(
    await callTool(page.request, "list_products", {}),
  );
  expect(beforeSave.products.some((product) => product.name === "Recipe inline basil")).toBe(false);
  await expect(page.getByLabel("Recipe name")).toHaveValue("Family Tomato Pasta Updated");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Family Tomato Pasta Updated", { exact: true })).toBeVisible();
  await expect(page.getByText("Simmer, cook and serve.", { exact: true })).toBeVisible();
  const saved = toolData<Record<string, any>>(
    await callTool(page.request, "get_recipe", { recipe_id: created.id }),
  );
  expect(saved.ingredients[0]).toMatchObject({
    product_name: "Recipe inline basil",
    quantity_value: 2,
    unit_code: "g",
  });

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

test("recipe ingredient amounts can be omitted or cleared with default units", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();

  const product = toolData<{ id: number }>(
    await callTool(page.request, "create_product", {
      name: "Optional amount parsley",
      default_unit_code: "g",
    }),
  );
  let recipeID: number | undefined;
  try {
    await page.goto("/app/recipes?view=new");
    await page.getByRole("button", { name: "Add ingredient", exact: true }).click();
    await page
      .getByRole("combobox", { name: "Ingredient 1", exact: true })
      .fill("Optional amount parsley");
    await page.getByRole("option", { name: "Optional amount parsley", exact: true }).click();
    await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("");
    await expect(page.getByRole("combobox", { name: "Unit", exact: true })).toBeDisabled();
    await page.getByLabel("Note", { exact: true }).fill("A bit, to taste");
    await page.getByLabel("Recipe name").fill("Seasoned to taste");
    await page.getByRole("button", { name: "Save recipe", exact: true }).click();
    await expect(page.getByRole("link", { name: "Seasoned to taste", exact: true })).toBeVisible();

    const recipes = toolData<{
      recipes: Array<{
        id: number;
        name: string;
        ingredients: Array<Record<string, unknown>>;
      }>;
    }>(await callTool(page.request, "list_recipes", {}));
    const recipe = recipes.recipes.find((item) => item.name === "Seasoned to taste")!;
    recipeID = recipe.id;
    expect(recipe.ingredients[0]).toMatchObject({
      product_id: product.id,
      quantity_value: null,
      unit_code: null,
      note: "A bit, to taste",
    });

    // Clearing an existing measured amount must also clear the saved unit.
    toolData(
      await callTool(page.request, "update_recipe", {
        recipe_id: recipeID,
        name: "Seasoned to taste",
        servings: 4,
        ingredients: [{ product_id: product.id, quantity_value: 5, unit_code: "g" }],
      }),
    );
    await page.goto(`/app/recipes?view=edit&recipe=${recipeID}`);
    await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("5");
    await page.getByLabel("Amount", { exact: true }).click();
    await page.getByLabel("Amount", { exact: true }).fill("");
    await expect(page.getByRole("combobox", { name: "Unit", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Seasoned to taste", exact: true }),
    ).toBeVisible();
    const saved = toolData<{ ingredients: Array<Record<string, unknown>> }>(
      await callTool(page.request, "get_recipe", { recipe_id: recipeID }),
    );
    expect(saved.ingredients[0]).toMatchObject({ quantity_value: null, unit_code: null });
  } finally {
    if (recipeID !== undefined)
      toolData(await callTool(page.request, "delete_recipe", { recipe_id: recipeID }));
    toolData(await callTool(page.request, "delete_product", { product_id: product.id }));
  }
});
