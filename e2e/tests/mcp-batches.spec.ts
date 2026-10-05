import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";

test("MCP batches add ingredients in two calls and reject invalid batches without partial writes", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

  const prefix = `Batch ${Date.now()}`;
  const products = toolData<{
    products: Array<{ id: number; name: string; default_unit_code: string }>;
  }>(
    await callTool(page.request, "create_products", {
      products: Array.from({ length: 50 }, (_, index) => ({
        name: `  ${prefix} ingredient ${index}  `,
        default_unit_code: " G ",
      })),
    }),
  ).products;
  expect(products).toHaveLength(50);
  expect(products.map((product) => product.name)).toEqual(
    Array.from({ length: 50 }, (_, index) => `${prefix} ingredient ${index}`),
  );
  expect(products.every((product) => product.default_unit_code === "g")).toBe(true);

  // The first insert must roll back when a later insert violates uniqueness.
  const rolledBackName = `${prefix} rolled back`;
  const duplicate = await callTool(page.request, "create_products", {
    products: [{ name: rolledBackName }, { name: products[0].name.toUpperCase() }],
  });
  expect(duplicate.result?.isError).toBe(true);
  const existing = toolData<{ products: Array<{ name: string }> }>(
    await callTool(page.request, "list_products", {}),
  ).products;
  expect(existing.some((product) => product.name === rolledBackName)).toBe(false);

  for (const entries of [
    [],
    Array.from({ length: 51 }, () => ({ name: "Too many" })),
    [{ name: `${prefix} bad unit`, default_unit_code: "invalid" }],
  ]) {
    expect(
      (await callTool(page.request, "create_products", { products: entries })).result?.isError,
    ).toBe(true);
  }

  const list = toolData<{ id: number }>(
    await callTool(page.request, "create_shopping_list", { name: `${prefix} shopping` }),
  );
  try {
    const items = products.map((product, index) => ({
      product_id: product.id,
      quantity_value: index + 1,
      unit_code: " G ",
      note: "  Lunch ingredients  ",
    }));
    const created = toolData<{ items: Array<Record<string, unknown>> }>(
      await callTool(page.request, "create_shopping_list_items", {
        shopping_list_id: list.id,
        items,
      }),
    ).items;
    expect(created).toHaveLength(50);
    expect(created[0]).toMatchObject({
      product_id: products[0].id,
      quantity_value: 1,
      unit_code: "g",
      note: "Lunch ingredients",
    });

    const privateCatalog = toolData<{ id: number }>(
      await callTool(page.request, "create_catalog", { name: `${prefix} private` }),
    );
    const privateProduct = toolData<{ products: Array<{ id: number }> }>(
      await callTool(page.request, "create_products", {
        catalog_id: privateCatalog.id,
        products: [{ name: `${prefix} private ingredient` }],
      }),
    ).products[0];
    for (const invalidItems of [
      [],
      [...items, items[0]],
      [items[0], { ...items[1], unit_code: "invalid" }],
      [items[0], { ...items[1], product_id: privateProduct.id }],
      [items[0], { ...items[1], quantity_value: -1 }],
    ]) {
      const rejected = await callTool(page.request, "create_shopping_list_items", {
        shopping_list_id: list.id,
        items: invalidItems,
      });
      expect(rejected.result?.isError).toBe(true);
    }
    expect(
      (
        await callTool(page.request, "create_shopping_list_items", {
          shopping_list_id: 2_147_483_647,
          items: [items[0]],
        })
      ).result?.isError,
    ).toBe(true);
    expect(
      (
        await callTool(page.request, "create_shopping_list_items", {
          household_id: 2_147_483_647,
          shopping_list_id: list.id,
          items: [items[0]],
        })
      ).result?.isError,
    ).toBe(true);
    const after = toolData<{ items: Array<Record<string, unknown>> }>(
      await callTool(page.request, "get_shopping_list", { shopping_list_id: list.id }),
    );
    expect(after.items).toEqual(created);
    expect(
      (
        await callTool(page.request, "create_products", {
          catalog_id: 2_147_483_647,
          products: [{ name: `${prefix} forbidden` }],
        })
      ).result?.isError,
    ).toBe(true);
  } finally {
    toolData(await callTool(page.request, "delete_shopping_list", { shopping_list_id: list.id }));
  }
});
