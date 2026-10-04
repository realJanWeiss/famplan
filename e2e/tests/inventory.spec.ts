import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";

test("inventory shares MCP and browser behavior", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

  const product = toolData<{ id: number }>(
    await callTool(page.request, "create_product", {
      name: "Inventory acceptance rice",
      default_unit_code: "kg",
    }),
  );
  const created = toolData<Record<string, any>>(
    await callTool(page.request, "create_inventory_item", {
      product_id: product.id,
      quantity_value: 2.5,
      unit_code: "kg",
      expiration_date: "2026-10-01",
      note: "For weekend dinner",
    }),
  );
  expect(created).toMatchObject({
    product_id: product.id,
    quantity_value: 2.5,
    unit_code: "kg",
    expiration_date: "2026-10-01",
    note: "For weekend dinner",
  });

  await page.goto("/app/inventory");
  await expect(page.getByRole("heading", { name: "At home", level: 1, exact: true })).toBeVisible();
  await expect(page.getByText("Inventory acceptance rice", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Change Inventory acceptance rice amount" }).click();
  await page.getByLabel("Amount remaining").fill("3.5");
  await page.getByRole("button", { name: "Save amount" }).click();
  await expect(
    page.getByRole("button", { name: "Change Inventory acceptance rice amount" }),
  ).toContainText("3.5");

  await page.getByRole("button", { name: "Open Inventory acceptance rice details" }).click();
  await page.getByLabel("Use by").fill("2026-10-04");
  await page.getByLabel("Note").fill("Use for soup");
  await page.getByLabel("Note").press("Enter");
  await expect(page.getByText(/Use for soup/)).toBeVisible();

  const updated = toolData<Record<string, any>>(
    await callTool(page.request, "get_inventory_item", { inventory_item_id: created.id }),
  );
  expect(updated).toMatchObject({
    quantity_value: 3.5,
    expiration_date: "2026-10-04",
    note: "Use for soup",
  });

  await page.getByRole("button", { name: "Open Inventory acceptance rice details" }).click();
  await page.getByRole("button", { name: "Remove this inventory entry" }).click();
  await page.getByRole("button", { name: "Remove entry" }).click();
  await expect(page.getByText("Your shelves are ready.")).toBeVisible();
  toolData(await callTool(page.request, "archive_product", { product_id: product.id }));

  const catalog = toolData<{ id: number }>(
    await callTool(page.request, "create_catalog", { name: "Inventory private catalog" }),
  );
  toolData<{ id: number }>(
    await callTool(page.request, "create_household", {
      name: "Inventory acceptance other household",
      catalog_id: catalog.id,
      timezone: "Europe/Vienna",
    }),
  );
  const otherProduct = toolData<{ id: number }>(
    await callTool(page.request, "create_product", {
      name: "Inventory acceptance other product",
      catalog_id: catalog.id,
    }),
  );
  const crossHousehold = await callTool(page.request, "create_inventory_item", {
    product_id: otherProduct.id,
    quantity_value: 1,
    unit_code: "count",
  });
  expect(crossHousehold.result?.isError).toBe(true);
});
