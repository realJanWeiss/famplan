import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";

test("product entry suggests, creates on save, and reuses names across At home and Shopping", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();

  const products = async () =>
    toolData<{ products: Array<{ id: number; name: string; default_unit_code: string }> }>(
      await callTool(page.request, "list_products", {}),
    ).products;
  try {
    await page.goto("/app/inventory");
    await page.getByRole("button", { name: "+ Add what you have" }).click();
    const dialog = page.getByRole("dialog");
    const input = dialog.getByRole("combobox", { name: "Product", exact: true });
    await input.fill("Unsubmitted pantry product");
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(
      (await products()).some((product) => product.name === "Unsubmitted pantry product"),
    ).toBe(false);

    await page.getByRole("button", { name: "+ Add what you have" }).click();
    await input.fill("Entry flow oat milk");
    await expect(
      dialog.getByText("“Entry flow oat milk” will be added when you save."),
    ).toBeVisible();
    await dialog.getByRole("combobox", { name: "Unit", exact: true }).click();
    await page.getByRole("option", { name: "Liter (l)", exact: true }).click();
    await dialog.getByLabel("Quantity", { exact: true }).fill("2");
    await dialog.getByLabel("Note", { exact: true }).fill("First batch");
    await dialog.getByRole("button", { name: "Add to inventory", exact: true }).click();
    await expect(dialog).toBeHidden();
    const milk = (await products()).find((product) => product.name === "Entry flow oat milk")!;
    expect(milk.default_unit_code).toBe("l");

    await page.getByRole("button", { name: "+ Add what you have" }).click();
    await input.fill("Entry flow oat");
    await expect(
      page.getByRole("option", { name: "Entry flow oat milk", exact: true }),
    ).toBeVisible();
    await input.press("ArrowDown");
    await input.press("Enter");
    await expect(input).toHaveValue("Entry flow oat milk");
    await expect(dialog.getByRole("combobox", { name: "Unit", exact: true })).toContainText(
      "Liter",
    );
    await expect(dialog).toBeVisible();
    // Editing a suggestion must clear its ID, so the typed name wins on submit.
    await input.fill("Entry flow lentils");
    await dialog.getByLabel("Note", { exact: true }).click();
    await expect(input).toHaveValue("Entry flow lentils");
    await dialog.getByRole("button", { name: "Add to inventory", exact: true }).click();
    await expect(dialog).toBeHidden();
    const inventory = toolData<{ items: Array<{ product_name: string }> }>(
      await callTool(page.request, "list_inventory", {}),
    );
    expect(inventory.items.some((item) => item.product_name === "Entry flow lentils")).toBe(true);

    await page.goto("/app/shopping");
    await page.getByRole("button", { name: "Add item", exact: true }).click();
    await input.fill("  ENTRY   FLOW oat milk  ");
    await dialog.getByLabel("Note", { exact: true }).fill("Reuse existing name");
    await dialog.getByLabel("Note", { exact: true }).press("Enter");
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Entry flow oat milk", { exact: true })).toBeVisible();
    const matching = (await products()).filter(
      (product) => product.name.toLowerCase() === "entry flow oat milk",
    );
    expect(matching).toHaveLength(1);
    expect(matching[0].id).toBe(milk.id);
  } finally {
    const names = ["Entry flow oat milk", "Entry flow lentils"];
    const lists = toolData<{
      lists: Array<{ items: Array<{ id: number; product_name: string }> }>;
    }>(await callTool(page.request, "list_shopping_lists", {}));
    for (const item of lists.lists
      .flatMap((list) => list.items)
      .filter((item) => names.includes(item.product_name)))
      toolData(
        await callTool(page.request, "delete_shopping_list_item", {
          shopping_list_item_id: item.id,
        }),
      );
    const stock = toolData<{ items: Array<{ id: number; product_name: string }> }>(
      await callTool(page.request, "list_inventory", {}),
    );
    for (const item of stock.items.filter((item) => names.includes(item.product_name)))
      toolData(
        await callTool(page.request, "delete_inventory_item", { inventory_item_id: item.id }),
      );
    for (const product of (await products()).filter((product) => names.includes(product.name)))
      toolData(await callTool(page.request, "delete_product", { product_id: product.id }));
  }
});
