import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";

test("shopping lists share MCP and browser behavior", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();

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
  await expect(page.getByRole("heading", { name: "Shop", level: 1, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Lists", exact: true }).click();
  await page.getByRole("button", { name: "Shopping acceptance weekend", exact: true }).click();
  await expect(page.getByText("Shopping acceptance apples", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Edit Shopping acceptance apples" }).click();
  await page.getByLabel("Quantity").fill("3");
  await page.getByLabel("Note").fill("Use for pie");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("3 kg · Use for pie", { exact: true })).toBeVisible();

  await page
    .getByRole("checkbox", { name: "Check Shopping acceptance apples", exact: true })
    .check();
  await expect(
    page.getByRole("checkbox", { name: "Uncheck Shopping acceptance apples", exact: true }),
  ).toBeChecked();
  await expect(page.getByText("Checks synced", { exact: true })).toBeVisible();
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

test("Shop preserves row order, survives offline reload and puts actual purchases away once", async ({
  page,
  context,
  browserName,
}) => {
  const listName = `Offline transfer list ${browserName}`;
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  const product = toolData<{ id: number }>(
    await callTool(page.request, "create_product", {
      name: `Offline transfer bananas ${browserName}`,
      default_unit_code: "pcs",
    }),
  );
  const list = toolData<{ id: number }>(
    await callTool(page.request, "create_shopping_list", { name: listName }),
  );
  const item = toolData<{ id: number }>(
    await callTool(page.request, "create_shopping_list_item", {
      shopping_list_id: list.id,
      product_id: product.id,
      quantity_value: 300,
      unit_code: "g",
    }),
  );
  await callTool(page.request, "create_shopping_list_item", {
    shopping_list_id: list.id,
    product_id: product.id,
    quantity_value: 100,
    unit_code: "g",
    note: "Buy another day",
  });
  await page.goto("/app/shopping");
  await page.getByRole("button", { name: "Lists", exact: true }).click();
  await page.getByRole("button", { name: listName, exact: true }).click();
  const rows = page.locator('section[aria-label="Shopping"] > ul > li');
  const order = await rows.locator("strong + span").allTextContents();
  await rows.first().getByRole("checkbox").check();
  await expect(page.getByText("Checks synced", { exact: true })).toBeVisible();
  expect(await rows.locator("strong + span").allTextContents()).toEqual(order);
  await rows.first().getByRole("checkbox").uncheck();
  await expect(page.getByText("Checks synced", { exact: true })).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await rows.first().getByRole("checkbox").check();
  await expect(rows.first().getByText("Pending sync", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Put away", exact: true })).toBeDisabled();
  if (browserName !== "webkit") {
    await page.reload();
    await expect(page.getByRole("heading", { name: "Shop · saved list" })).toBeVisible();
    await expect(page.locator("#items input").first()).toBeChecked();
    await expect(page.getByText(/session has not been verified offline/)).toBeVisible();
  } else {
    // WebKit's offline emulation rejects even a literal service-worker navigation
    // response with an internal error. Chromium exercises the complete reload path.
    test.info().annotations.push({
      type: "browser limitation",
      description: "WebKit offline checks/reconnect are covered; offline reload runs in Chromium.",
    });
  }
  await context.setOffline(false);
  if (browserName !== "webkit") {
    await page.getByRole("link", { name: "Reconnect and verify session" }).click();
  }
  await expect(page.getByText("Checks synced", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Put away", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Put away", exact: true }).click();
  await page.getByRole("combobox", { name: "Bought unit" }).click();
  await page.getByRole("option", { name: "Pieces (pcs)", exact: true }).click();
  await expect(page.getByLabel("Actually bought")).toHaveValue("");
  await page.getByRole("button", { name: "Confirm put-away", exact: true }).click();
  await expect(page.getByLabel("Actually bought")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByLabel("Actually bought").fill("3");
  await page.getByRole("button", { name: "Confirm put-away", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  const first = toolData<{
    receipts: Array<{
      sourceItemId: number;
      inventoryItemId: number;
      quantityValue: number;
      unitCode: string;
    }>;
  }>(await callTool(page.request, "list_shopping_transfers", {}));
  const receipt = first.receipts.find((r) => r.sourceItemId === item.id)!;
  expect(receipt).toMatchObject({ quantityValue: 3, unitCode: "pcs" });
  const retry = toolData<{ receipts: Array<{ inventoryItemId: number }> }>(
    await callTool(page.request, "put_away_shopping_items", {
      items: [{ shopping_list_item_id: item.id, quantity_value: 3, unit_code: "pcs" }],
    }),
  );
  expect(retry.receipts[0]?.inventoryItemId).toBe(receipt.inventoryItemId);
  await page.getByText("Recently put away", { exact: true }).click();
  await expect(page.getByRole("link", { name: "Correct At home entry" }).first()).toHaveAttribute(
    "href",
    `/app/inventory?item=${receipt.inventoryItemId}`,
  );
});

test("shopping forms reset between edits and validate new items", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  await page.goto("/app/shopping");
  await page.getByRole("button", { name: "Lists", exact: true }).click();
  await page.getByLabel("Custom list name").fill("Form reset list");
  await page.getByLabel("Custom list name").press("Enter");
  await expect(page.getByLabel("Custom list name")).toHaveValue("");
  const list = page.getByRole("button", { name: "Form reset list ✓", exact: true }).locator("..");
  await list.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(page.getByLabel("New list name")).toHaveValue("Form reset list");
  await page.getByLabel("New list name").fill("Unsaved rename");
  await page.getByRole("button", { name: "Cancel rename" }).click();
  await expect(page.getByLabel("Custom list name")).toHaveValue("");
  await page.getByRole("button", { name: "Close sheet" }).click();

  await page.getByRole("button", { name: "Add item", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add item", exact: true }).click();
  await expect(dialog.getByRole("combobox", { name: "Product", exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await dialog.getByLabel("Find a product").fill("Form reset apples");
  await dialog.getByRole("button", { name: "Use or create “Form reset apples”" }).click();
  await expect(dialog.getByRole("combobox", { name: "Product", exact: true })).toContainText(
    "Form reset apples",
  );
  await dialog.getByLabel("Quantity").fill("-1");
  await dialog.getByRole("button", { name: "Add item", exact: true }).click();
  await expect(dialog.getByLabel("Quantity")).toHaveAttribute("aria-invalid", "true");
  await dialog.getByLabel("Quantity").fill("2");
  await dialog.getByLabel("Note", { exact: true }).fill("Keyboard submission");
  await dialog.getByLabel("Note", { exact: true }).press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByText("2 pieces · Keyboard submission", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Add item", exact: true }).click();
  await expect(dialog.getByLabel("Quantity")).toHaveValue("1");
  await expect(dialog.getByLabel("Note", { exact: true })).toHaveValue("");
  await expect(dialog.getByRole("combobox", { name: "Product", exact: true })).toContainText(
    "Choose product",
  );
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Lists", exact: true }).click();
  await page.getByRole("button", { name: "Delete Form reset list", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Delete Form reset list", exact: true }),
  ).toHaveCount(0);
});
