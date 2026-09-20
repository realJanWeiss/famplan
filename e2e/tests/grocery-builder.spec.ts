import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";
import type { GroceryPreview } from "../../app/src/features/shopping/grocery-service";

test("meal groceries scale, preview, and add through browser and MCP without duplicate shortfalls", async ({
  page,
  baseURL,
}) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  const invoke = async <T>(name: string, input: Record<string, unknown>) =>
    toolData<T>(await callTool(page.request, name, input));
  const household = await invoke<{ id: number }>("create_household", {
    name: "Grocery builder household",
    timezone: "Europe/Vienna",
  });
  await page
    .context()
    .addCookies([{ name: "famplan_household", value: String(household.id), url: baseURL! }]);
  const rice = await invoke<{ id: number }>("create_product", { name: "Grocery builder rice" });
  const salt = await invoke<{ id: number }>("create_product", { name: "Grocery builder salt" });
  const recipe = await invoke<{ id: number }>("create_recipe", {
    name: "Grocery builder dinner",
    servings: 4,
    steps: [],
    ingredients: [
      { product_id: rice.id, quantity_value: 300, unit_code: "g" },
      { product_id: rice.id, quantity_value: 0.3, unit_code: "kg" },
      { product_id: rice.id, quantity_value: 20, unit_code: "g", optional: true },
      { product_id: salt.id },
    ],
  });
  await invoke("create_meal_plan_item", {
    planned_date: "2026-10-10",
    meal_slot: "dinner",
    servings: 6,
    recipe_id: recipe.id,
  });
  const stock = await invoke<{ id: number }>("create_inventory_item", {
    product_id: rice.id,
    quantity_value: 0.25,
    unit_code: "kg",
  });
  const expired = await invoke<{ id: number }>("create_inventory_item", {
    product_id: rice.id,
    quantity_value: 100,
    unit_code: "g",
    expiration_date: "2026-10-09",
  });
  const incompatible = await invoke<{ id: number }>("create_inventory_item", {
    product_id: rice.id,
    quantity_value: 100,
    unit_code: "ml",
  });
  const { lists } = await invoke<{ lists: Array<{ id: number; system_key: string }> }>(
    "list_shopping_lists",
    {},
  );
  const grocery = lists.find((list) => list.system_key === "grocery")!;
  await invoke("create_shopping_list_item", {
    shopping_list_id: grocery.id,
    product_id: rice.id,
    quantity_value: 0.1,
    unit_code: "kg",
    note: "Keep my note",
  });
  const options = {
    from_date: "2026-10-10",
    to_date: "2026-10-10",
    subtract_inventory: true,
    include_optional: false,
  };
  const preview = await invoke<GroceryPreview>("preview_grocery_list", options);
  expect(preview.rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        product_id: rice.id,
        required: 900,
        inventory: 250,
        on_list: 100,
        to_add: 550,
      }),
    ]),
  );
  const decisions = preview.rows
    .filter((row) => row.needs_review)
    .map((row) =>
      row.required === null
        ? { row_key: row.row_key, action: "skip" }
        : { row_key: row.row_key, action: "buy_required" },
    );
  const primary = toolData<GroceryPreview>(
    await callTool(page.request, "preview_grocery_list", options, {
      "x-famplan-household-id": "1",
    }),
  );
  expect(primary).toMatchObject({ meal_count: 0, rows: [] });
  expect(
    (
      await callTool(
        page.request,
        "apply_grocery_list",
        { ...options, preview_token: preview.preview_token },
        { "x-famplan-household-id": "1" },
      )
    ).result?.isError,
  ).toBe(true);
  expect(preview.warnings.join(" ")).toContain("optional ingredient excluded");
  expect(preview.rows.find((row) => row.product_id === salt.id)).toMatchObject({
    required: null,
    needs_review: true,
  });
  expect(preview.warnings.join(" ")).toContain("expiring");
  expect(preview.rows[0].incompatible_stock).toEqual([{ quantity: 100, unit_code: "ml" }]);
  const optional = await invoke<GroceryPreview>("preview_grocery_list", {
    ...options,
    include_optional: true,
    subtract_inventory: false,
  });
  expect(optional.rows[0]).toMatchObject({ required: 930, inventory: 0, to_add: 830 });
  expect(
    (await callTool(page.request, "preview_grocery_list", { ...options, from_date: "2026-10-11" }))
      .result?.isError,
  ).toBe(true);
  expect(
    (await callTool(page.request, "preview_grocery_list", { ...options, to_date: "2026-12-10" }))
      .result?.isError,
  ).toBe(true);
  const empty = await invoke<GroceryPreview>("preview_grocery_list", {
    ...options,
    from_date: "2026-10-11",
    to_date: "2026-10-11",
  });
  expect(empty).toMatchObject({ meal_count: 0, rows: [] });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app/meal-plan");
  await page.getByText("Review groceries for these meals", { exact: true }).click();
  await page.getByLabel("From date", { exact: true }).fill(options.from_date);
  await page.getByLabel("To date", { exact: true }).fill(options.to_date);
  await page.getByRole("button", { name: "Preview grocery list" }).click();
  await expect(page.getByRole("region", { name: "Build grocery list" })).toContainText("550");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: "/tmp/famplan-grocery-preview.png", fullPage: true });
  await page
    .getByRole("radio", { name: /Buy the recipe amount/ })
    .first()
    .check();
  await page.getByRole("radio", { name: "Keep this off the list" }).last().check();
  await page.getByRole("checkbox", { name: "Include optional ingredients" }).check();
  await expect(page.getByRole("button", { name: "Add reviewed items to Grocery" })).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Include optional ingredients" }).uncheck();
  await page.getByRole("button", { name: "Preview grocery list" }).click();
  await expect(page.getByRole("button", { name: "Add reviewed items to Grocery" })).toBeDisabled();
  await page
    .getByRole("radio", { name: /Buy the recipe amount/ })
    .first()
    .check();
  await page.getByRole("radio", { name: "Enter what to buy" }).last().check();
  const saltReview = page.getByRole("article").filter({ hasText: "Grocery builder salt" });
  await saltReview.getByLabel("Quantity to buy").fill("2");
  await saltReview.getByRole("combobox", { name: "Purchase unit" }).click();
  await page.getByRole("option", { name: "Gram (g)", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add reviewed items to Grocery" })).toBeEnabled();
  await page.getByRole("radio", { name: "Keep this off the list" }).last().check();
  await page.getByRole("button", { name: "Add reviewed items to Grocery" }).click();
  await expect(page.getByRole("status")).toContainText("Added 1 item to Grocery.");
  await page.getByRole("link", { name: "Open Grocery" }).click();
  await expect(page.getByRole("button", { name: /Grocery builder rice/ }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /Grocery builder rice/ }).first()).toBeVisible();

  // The durable receipt recognizes repeated applications with the same decisions.
  expect(
    await invoke("apply_grocery_list", {
      ...options,
      preview_token: preview.preview_token,
      decisions,
    }),
  ).toMatchObject({ added_items: 0, already_applied: true });
  const covered = await invoke<GroceryPreview>("preview_grocery_list", options);
  expect(covered.rows[0].to_add).toBe(0);
  expect(
    await invoke("apply_grocery_list", {
      ...options,
      preview_token: covered.preview_token,
      decisions: covered.rows
        .filter((row) => row.needs_review)
        .map((row) => ({ row_key: row.row_key, action: "skip" })),
    }),
  ).toMatchObject({ added_items: 0 });

  const list = await invoke<{
    items: Array<{ id: number; product_id: number; note: string | null }>;
  }>("get_shopping_list", { shopping_list_id: grocery.id });
  for (const item of list.items.filter(
    (item) => item.product_id === rice.id && item.note === null,
  )) {
    await invoke("delete_shopping_list_item", { shopping_list_item_id: item.id });
  }
  // Change the planned quantity to create a distinct reviewed operation.
  const plans = await invoke<{ items: Array<{ id: number }> }>("list_meal_plan", options);
  await invoke("update_meal_plan_item", { meal_plan_item_id: plans.items[0].id, servings: 7 });
  const concurrent = await invoke<GroceryPreview>("preview_grocery_list", options);
  await Promise.all(
    [1, 2].map(() =>
      callTool(page.request, "apply_grocery_list", {
        ...options,
        preview_token: concurrent.preview_token,
        decisions,
      }),
    ),
  );
  const afterConcurrent = await invoke<GroceryPreview>("preview_grocery_list", options);
  expect(afterConcurrent.rows[0]).toMatchObject({ on_list: 800, to_add: 0 });

  const finalList = await invoke<{ items: Array<{ id: number; product_id: number }> }>(
    "get_shopping_list",
    { shopping_list_id: grocery.id },
  );
  for (const item of finalList.items.filter((item) => item.product_id === rice.id))
    await invoke("delete_shopping_list_item", { shopping_list_item_id: item.id });
  for (const item of [stock, expired, incompatible])
    await invoke("delete_inventory_item", { inventory_item_id: item.id });
  await invoke("delete_recipe", { recipe_id: recipe.id });
});
