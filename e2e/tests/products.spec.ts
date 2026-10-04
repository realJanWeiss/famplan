import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";

test("products share MCP and browser behavior", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Household menu" }).click();
  await page.getByRole("link", { name: "Products" }).click();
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
  await page.getByLabel("Product name").press("Enter");
  await expect(page.getByText("Extra Virgin Olive Oil", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "+ Add product", exact: true }).click();
  await expect(page.getByLabel("Product name")).toHaveValue("");
  await expect(page.getByRole("button", { name: "Add product", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();

  await page.getByRole("button", { name: "Edit Extra Virgin Olive Oil" }).click();
  await page.getByRole("button", { name: "Archive product" }).click();
  await expect(page.getByRole("button", { name: "Edit Extra Virgin Olive Oil", exact: true })).not.toBeVisible();
  await page.getByRole("tab", { name: "Archived" }).click();
  const archivedProduct = page.getByRole("listitem").filter({ hasText: "Extra Virgin Olive Oil" });
  await expect(archivedProduct).toBeVisible();

  await archivedProduct.getByRole("button", { name: "Edit Extra Virgin Olive Oil" }).click();
  await page.getByRole("button", { name: "Restore product" }).click();
  await page.getByRole("tab", { name: "Active" }).click();
  await page.getByRole("button", { name: "Edit Extra Virgin Olive Oil" }).click();
  await page.getByRole("button", { name: "Delete product" }).click();
  const confirmation = page.getByRole("alertdialog", { name: "Delete Extra Virgin Olive Oil?" });
  await expect(confirmation.getByRole("button", { name: "Keep product" })).toBeFocused();
  await page.goBack();
  await expect(confirmation).toBeHidden();
  await expect(page.getByLabel("Product name")).toHaveValue("Extra Virgin Olive Oil");
  await expect(page).toHaveURL(/\/app\/products$/);
  await page.getByRole("button", { name: "Delete product" }).click();
  await confirmation.getByRole("button", { name: "Delete product" }).click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Extra Virgin Olive Oil" }),
  ).not.toBeVisible();

  const mcpProduct = toolData<{ id: number }>(
    await callTool(page.request, "create_product", { name: "MCP Lifecycle Product" }),
  );
  const mcpArchived = toolData<{ archived_at: string | null }>(
    await callTool(page.request, "archive_product", { product_id: mcpProduct.id }),
  );
  expect(mcpArchived.archived_at).not.toBeNull();
  const mcpUnarchived = toolData<{ archived_at: string | null }>(
    await callTool(page.request, "unarchive_product", { product_id: mcpProduct.id }),
  );
  expect(mcpUnarchived.archived_at).toBeNull();
  expect(
    toolData<{ deleted: boolean }>(
      await callTool(page.request, "delete_product", { product_id: mcpProduct.id }),
    ),
  ).toMatchObject({ deleted: true });

  const referencedProduct = toolData<{ id: number }>(
    await callTool(page.request, "create_product", {
      name: "Referenced Product",
      default_unit_code: "kg",
    }),
  );
  const inventoryItem = toolData<{ id: number }>(
    await callTool(page.request, "create_inventory_item", {
      product_id: referencedProduct.id,
      quantity_value: 1,
      unit_code: "kg",
    }),
  );
  await page.reload();
  const referencedRow = page.getByRole("listitem").filter({ hasText: "Referenced Product" });
  await referencedRow.getByRole("button", { name: "Edit Referenced Product" }).click();
  await page.getByRole("button", { name: "Delete product" }).click();
  const referencedConfirmation = page.getByRole("alertdialog", {
    name: "Delete Referenced Product?",
  });
  await referencedConfirmation.getByRole("button", { name: "Delete product" }).click();
  await expect(referencedConfirmation.getByRole("alert")).toHaveText(
    "product is referenced and cannot be deleted",
  );

  await callTool(page.request, "delete_inventory_item", { inventory_item_id: inventoryItem.id });
  await referencedConfirmation.getByRole("button", { name: "Delete product" }).click();
  await expect(referencedRow).not.toBeVisible();
});
