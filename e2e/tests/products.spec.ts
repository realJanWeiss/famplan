import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";

test("products share MCP and browser behavior", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Products", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Products", level: 1 })).toBeVisible();

  const units = toolData<{ units: Array<{ code: string }> }>(
    await callTool(page.request, "list_units", {}),
  );
  expect(units.units.map((unit) => unit.code)).toContain("ml");

  const createdProduct = toolData<Record<string, unknown>>(
    await callTool(page.request, "create_product", {
      name: "  Olive   Oil ",
      default_unit_code: "ml",
    }),
  );
  expect(createdProduct).toMatchObject({
    name: "Olive Oil",
    normalized_name: "olive oil",
    default_unit_code: "ml",
  });

  const duplicate = await callTool(page.request, "create_product", { name: "olive oil" });
  expect(duplicate.result?.isError).toBe(true);

  await page.reload();
  await expect(page.getByText("Olive Oil", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit Olive Oil" }).click();
  await page.getByLabel("Product name").fill("Extra Virgin Olive Oil");
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page.getByText("Extra Virgin Olive Oil", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Archive Extra Virgin Olive Oil" }).click();
  await expect(page.getByText("No active products yet. Add the first one above.")).toBeVisible();
  await page.getByLabel("Show archived").check();
  const archivedProduct = page.getByRole("listitem").filter({ hasText: "Extra Virgin Olive Oil" });
  await expect(archivedProduct).toBeVisible();
  await expect(archivedProduct.getByText("Archived", { exact: true })).toBeVisible();
});
