import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";

test("shopping lists share MCP and browser behavior", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Good to see you, Jan." })).toBeVisible();

  const product = toolData<{ id: number }>(
    await callTool(page.request, "create_product", {
      name: "Shopping acceptance apples",
      default_unit_code: "kg",
    }),
  );
  const customList = toolData<{ id: number }>(
    await callTool(page.request, "create_shopping_list", {
      name: "Shopping acceptance weekend",
    }),
  );
  const item = toolData<Record<string, any>>(
    await callTool(page.request, "create_shopping_list_item", {
      shopping_list_id: customList.id,
      product_id: product.id,
      quantity_value: 2,
      unit_code: "kg",
      note: "Choose crisp ones",
    }),
  );
  expect(item).toMatchObject({
    shopping_list_id: customList.id,
    product_id: product.id,
    quantity_value: 2,
    unit_code: "kg",
    note: "Choose crisp ones",
    checked_at: null,
    checked_by_member_id: null,
  });

  const lists = toolData<{ lists: Array<Record<string, any>> }>(
    await callTool(page.request, "list_shopping_lists", {}),
  );
  const grocery = lists.lists.find((list) => list.system_key === "grocery");
  expect(grocery).toMatchObject({ name: "Grocery", system_key: "grocery" });
  expect(grocery?.items).toEqual([]);

  const groceryDelete = await callTool(page.request, "delete_shopping_list", {
    shopping_list_id: grocery!.id,
  });
  expect(groceryDelete.result?.isError).toBe(true);

  await page.goto("/app/shopping");
  await expect(page.getByRole("heading", { name: "Shopping", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: /Shopping acceptance weekend/ }).click();
  await expect(page.getByText("Shopping acceptance apples", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Edit Shopping acceptance apples" }).click();
  await page.getByLabel("Quantity").fill("3");
  await page.getByLabel("Note").fill("Use for pie");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("3 kg", { exact: true })).toBeVisible();
  await expect(page.getByText("Use for pie", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Check Shopping acceptance apples" }).click();
  await expect(page.getByText("Checked", { exact: true })).toBeVisible();
  const checked = toolData<Record<string, any>>(
    await callTool(page.request, "get_shopping_list_item", {
      shopping_list_item_id: item.id,
    }),
  );
  expect(checked.checked_at).toEqual(expect.any(String));
  expect(checked.checked_by_member_id).toEqual(expect.any(Number));

  await callTool(page.request, "check_shopping_list_item", {
    shopping_list_item_id: item.id,
    checked: false,
  });
  const unchecked = toolData<Record<string, any>>(
    await callTool(page.request, "get_shopping_list_item", {
      shopping_list_item_id: item.id,
    }),
  );
  expect(unchecked).toMatchObject({ checked_at: null, checked_by_member_id: null });

  const checkedWithInventory = toolData<Record<string, any>>(
    await callTool(page.request, "check_shopping_list_item", {
      shopping_list_item_id: item.id,
      inventory: {
        quantity_value: 3,
        unit_code: "kg",
        note: "Bought for pie",
      },
    }),
  );
  expect(checkedWithInventory.item.checked_at).toEqual(expect.any(String));
  expect(checkedWithInventory.inventory_item_id).toEqual(expect.any(Number));

  const inventory = toolData<Record<string, any>>(
    await callTool(page.request, "get_inventory_item", {
      inventory_item_id: checkedWithInventory.inventory_item_id,
    }),
  );
  expect(inventory).toMatchObject({
    product_id: product.id,
    quantity_value: 3,
    note: "Bought for pie",
  });
  expect(inventory).not.toHaveProperty("source_shopping_item_id");

  const atomicItem = toolData<{ id: number }>(
    await callTool(page.request, "create_shopping_list_item", {
      shopping_list_id: customList.id,
      product_id: product.id,
      quantity_value: 1,
      unit_code: "kg",
    }),
  );
  const invalidCheck = await callTool(page.request, "check_shopping_list_item", {
    shopping_list_item_id: atomicItem.id,
    inventory: { quantity_value: 1, unit_code: "not-a-unit" },
  });
  expect(invalidCheck.result?.isError).toBe(true);
  const afterInvalidCheck = toolData<Record<string, any>>(
    await callTool(page.request, "get_shopping_list_item", {
      shopping_list_item_id: atomicItem.id,
    }),
  );
  expect(afterInvalidCheck).toMatchObject({ checked_at: null, checked_by_member_id: null });

  toolData(
    await callTool(page.request, "delete_shopping_list_item", {
      shopping_list_item_id: atomicItem.id,
    }),
  );
  toolData(
    await callTool(page.request, "delete_shopping_list", {
      shopping_list_id: customList.id,
    }),
  );
});
