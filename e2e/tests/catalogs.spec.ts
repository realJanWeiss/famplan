import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";

test("households see shared recipes and products together without selecting a collection", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  const source = toolData<{ id: number }>(
    await callTool(page.request, "create_household", {
      name: "Sharing source home",
      timezone: "UTC",
    }),
  );
  const catalogs = toolData<{ catalogs: Array<{ id: number; household_ids: number[] }> }>(
    await callTool(page.request, "catalogs", {}),
  ).catalogs;
  const sourceCatalog = catalogs.find((item) => item.household_ids.includes(source.id))!;
  await page.context().addCookies([
    { name: "famplan_household", value: String(source.id), url: baseURL! },
    // A legacy catalog cookie must not redirect household writes.
    { name: "famplan_catalog", value: String(catalogs[0].id), url: baseURL! },
  ]);
  await page.goto("/app/products");
  await page.getByRole("button", { name: "+ Add product", exact: true }).click();
  await page.getByLabel("Product name").fill("Shared household rice");
  await page.getByRole("button", { name: "Add product", exact: true }).click();
  await expect(page.getByText("Shared household rice", { exact: true })).toBeVisible();
  const product = toolData<{ products: Array<{ id: number; name: string }> }>(
    await callTool(page.request, "list_products", { catalog_id: sourceCatalog.id }),
  ).products.find((item) => item.name === "Shared household rice")!;
  const recipe = toolData<{ id: number }>(
    await callTool(page.request, "create_recipe", {
      catalog_id: sourceCatalog.id,
      name: "Shared household dinner",
      servings: 2,
      ingredients: [{ product_id: product.id, quantity_value: 200, unit_code: "g" }],
      steps: [{ instruction: "Cook rice" }],
    }),
  );
  await page.getByRole("button", { name: "Household menu" }).click();
  await expect(page.getByRole("combobox", { name: "Switch catalog" })).not.toBeVisible();
  await page.getByRole("link", { name: "Sharing", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sharing", exact: true })).toBeVisible();

  const recipientContext = await browser.newContext({ baseURL });
  try {
    const recipient = await recipientContext.newPage();
    await recipient.goto("/");
    await recipient.getByLabel("Username").fill("lena");
    await recipient.getByLabel("Password").fill("lena-password");
    await recipient.getByRole("button", { name: "Sign in" }).click();
    await expect(recipient.getByRole("heading", { name: "Today" })).toBeVisible();
    const target = toolData<{ id: number }>(
      await callTool(recipient.request, "create_household", {
        name: "Sharing recipient home",
        timezone: "UTC",
      }),
    );
    await recipientContext.addCookies([
      { name: "famplan_household", value: String(target.id), url: baseURL! },
    ]);
    await recipient.goto("/app/products");
    await recipient.getByRole("button", { name: "+ Add product", exact: true }).click();
    await recipient.getByLabel("Product name").fill("Recipient own product");
    await recipient.getByRole("button", { name: "Add product", exact: true }).click();
    await expect(recipient.getByText("Recipient own product", { exact: true })).toBeVisible();

    await page.getByLabel("Household name").fill("Sharing recipient home");
    await page.getByRole("button", { name: "Share with household", exact: true }).click();
    await expect(
      page.getByText("Sharing recipient home can now view these recipes and products."),
    ).toBeVisible();
    await recipient.reload();
    await expect(recipient.getByText("Recipient own product", { exact: true })).toBeVisible();
    await expect(
      recipient.getByRole("button", { name: "Edit Shared household rice", exact: true }),
    ).toBeDisabled();
    await recipient.goto(`/app/recipes?view=detail&recipe=${recipe.id}`);
    await expect(
      recipient.getByRole("heading", { name: "Shared household dinner", exact: true }),
    ).toBeVisible();
    await expect(
      recipient.getByRole("button", { name: "Plan this meal", exact: true }),
    ).toBeEnabled();
    await expect(
      recipient.getByRole("button", { name: "Edit Shared household dinner", exact: true }),
    ).not.toBeVisible();
    const denied = await callTool(recipient.request, "update_product", {
      catalog_id: sourceCatalog.id,
      product_id: product.id,
      name: "Denied change",
    });
    expect(denied.result?.isError).toBe(true);
    await recipient.goto("/app/products");
    await recipient.getByRole("button", { name: "+ Add product", exact: true }).click();
    await recipient.getByLabel("Product name").fill("Recipient default stays private");
    await recipient.getByRole("button", { name: "Add product", exact: true }).click();
    await expect(
      recipient.getByText("Recipient default stays private", { exact: true }),
    ).toBeVisible();
    const sourceProducts = toolData<{ products: Array<{ name: string }> }>(
      await callTool(page.request, "list_products", { catalog_id: sourceCatalog.id }),
    ).products;
    expect(sourceProducts.some((item) => item.name === "Recipient default stays private")).toBe(
      false,
    );

    await page.getByLabel("Household name").fill("Sharing recipient home");
    await page.getByRole("combobox", { name: /^Permission/ }).click();
    await page.getByRole("option", { name: "Can edit", exact: true }).click();
    await page.getByRole("button", { name: "Share with household", exact: true }).click();
    await expect(
      page.getByText("Sharing recipient home can now edit these recipes and products."),
    ).toBeVisible();
    await recipient.goto(`/app/recipes?view=detail&recipe=${recipe.id}`);
    await recipient.getByText("Recipe actions", { exact: true }).click();
    await recipient
      .getByRole("button", { name: "Edit Shared household dinner", exact: true })
      .click();
    await expect(
      recipient.getByRole("heading", { name: "Edit recipe", exact: true }),
    ).toBeVisible();
    await expect(
      recipient.getByRole("combobox", { name: "Ingredient 1", exact: true }),
    ).toHaveValue("Shared household rice");
    await recipient.getByLabel("Recipe name").fill("Edited shared dinner");
    await recipient.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect(
      recipient.getByRole("heading", { name: "Edited shared dinner", exact: true }),
    ).toBeVisible();
    await recipient.goto("/app/sharing");
    await recipient.getByRole("combobox", { name: /^Save new items to/ }).click();
    await recipient.getByRole("option", { name: "Sharing source home", exact: true }).click();
    await expect(recipient.getByText("New recipes and products will be saved here.")).toBeVisible();
    await recipient.goto("/app/products");
    await recipient.getByRole("button", { name: "+ Add product", exact: true }).click();
    await recipient.getByLabel("Product name").fill("Deliberate shared default product");
    await recipient.getByRole("button", { name: "Add product", exact: true }).click();
    await expect(
      recipient.getByText("Deliberate shared default product", { exact: true }),
    ).toBeVisible();
    const sharedProducts = toolData<{ products: Array<{ name: string }> }>(
      await callTool(page.request, "list_products", { catalog_id: sourceCatalog.id }),
    ).products;
    expect(sharedProducts.some((item) => item.name === "Deliberate shared default product")).toBe(
      true,
    );
    await page.goto(`/app/recipes?view=detail&recipe=${recipe.id}&catalog=${catalogs[0].id}`);
    await expect(
      page.getByRole("heading", { name: "Edited shared dinner", exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Edited shared dinner", exact: true }),
    ).toBeVisible();
  } finally {
    await recipientContext.close();
  }
});
