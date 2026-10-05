import { expect, test } from "@playwright/test";
import { callTool, initializeMCP, mcpHeaders, oauthHeaders } from "./helpers/mcp";

const expectedTools = [
  "add_household_member",
  "catalogs",
  "create_catalog",
  "catalog_members",
  "add_catalog_member",
  "remove_catalog_member",
  "attach_catalog",
  "archive_product",
  "apply_grocery_list",
  "preview_grocery_list",
  "cancel_todo",
  "check_shopping_list_item",
  "complete_todo",
  "create_household",
  "create_inventory_item",
  "create_meal_plan_item",
  "create_product",
  "create_products",
  "create_recipe",
  "create_shopping_list",
  "create_shopping_list_item",
  "create_shopping_list_items",
  "create_todo",
  "create_todo_recurrence",
  "delete_product",
  "delete_inventory_item",
  "delete_meal_plan_item",
  "delete_recipe",
  "delete_recipe_review",
  "delete_shopping_list",
  "delete_shopping_list_item",
  "delete_todo",
  "delete_todo_recurrence",
  "get_inventory_item",
  "get_meal_plan_item",
  "get_product",
  "get_recipe",
  "get_recipe_availability",
  "get_shopping_list",
  "get_shopping_list_item",
  "get_todo",
  "get_todo_recurrence",
  "household",
  "households",
  "list_inventory",
  "list_meal_plan",
  "list_products",
  "list_recipes",
  "list_shopping_list_items",
  "list_shopping_lists",
  "list_shopping_transfers",
  "list_todo_assignees",
  "list_todo_recurrences",
  "list_todos",
  "list_units",
  "me",
  "put_away_shopping_items",
  "review_recipe",
  "update_inventory_item",
  "update_meal_plan_item",
  "update_product",
  "update_recipe",
  "update_shopping_list",
  "update_shopping_list_item",
  "update_todo",
  "update_todo_recurrence",
  "unarchive_product",
].sort();

test("MCP exposes the complete tool surface with bounded, observable requests", async ({
  page,
  request,
}) => {
  const oversized = await request.post("/mcp", {
    data: { value: "x".repeat(256 * 1024) },
    headers: mcpHeaders,
  });
  expect(oversized.status()).toBe(413);
  expect(oversized.headers()["x-request-id"]).toBeTruthy();
  await expect(oversized.json()).resolves.toMatchObject({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Payload too large" },
    id: null,
  });

  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

  const authorization = await oauthHeaders(page.request);
  const malformed = await page.request.post("/mcp", {
    data: "{invalid",
    headers: { ...mcpHeaders, ...authorization },
  });
  expect(malformed.status()).toBe(400);
  await expect(malformed.json()).resolves.toMatchObject({
    jsonrpc: "2.0",
    error: { code: -32700 },
  });

  const listed = await page.request.post("/mcp", {
    data: { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
    headers: { ...mcpHeaders, ...authorization, "X-Request-ID": "mcp-surface-acceptance" },
  });
  expect(listed.status()).toBe(200);
  expect(listed.headers()["x-request-id"]).toBe("mcp-surface-acceptance");
  expect(Number(listed.headers()["x-ratelimit-remaining"])).toBeGreaterThan(0);
  const listedBody = (await listed.json()) as { result: { tools: Array<{ name: string }> } };
  expect(listedBody.result.tools.map((tool) => tool.name).sort()).toEqual(expectedTools);

  const tools = listedBody.result.tools as Array<{
    name: string;
    inputSchema: { properties?: Record<string, unknown>; required?: string[] };
    annotations: {
      readOnlyHint: boolean;
      destructiveHint: boolean;
      idempotentHint: boolean;
      openWorldHint: boolean;
    };
  }>;
  for (const tool of tools) {
    expect(tool.annotations.openWorldHint, tool.name).toBe(false);
    expect(typeof tool.annotations.readOnlyHint, tool.name).toBe("boolean");
    expect(typeof tool.annotations.destructiveHint, tool.name).toBe("boolean");
    expect(typeof tool.annotations.idempotentHint, tool.name).toBe("boolean");
  }
  for (const name of [
    "me",
    "households",
    "catalogs",
    "list_recipes",
    "list_inventory",
    "list_meal_plan",
    "get_recipe_availability",
  ]) {
    expect(tools.find((tool) => tool.name === name)?.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
  }
  for (const name of ["create_products", "create_recipe", "create_shopping_list_items"]) {
    expect(tools.find((tool) => tool.name === name)?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
    });
  }
  for (const name of [
    "delete_recipe",
    "update_recipe",
    "create_meal_plan_item",
    "check_shopping_list_item",
  ]) {
    expect(tools.find((tool) => tool.name === name)?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
    });
  }
  // These reads can initialize the permanent Grocery list and must not claim read-only.
  for (const name of ["list_shopping_lists", "preview_grocery_list"]) {
    expect(tools.find((tool) => tool.name === name)?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    });
  }
  const accountTools = new Set([
    "me",
    "households",
    "create_household",
    "list_units",
    "catalogs",
    "create_catalog",
  ]);
  for (const tool of tools.filter((tool) => !accountTools.has(tool.name))) {
    const catalogTool =
      /product|recipe|catalog_member/.test(tool.name) && tool.name !== "get_recipe_availability";
    const parameter = catalogTool ? "catalog_id" : "household_id";
    expect(tool.inputSchema.properties).toHaveProperty(parameter);
    expect(tool.inputSchema.required).toContain(parameter);
  }
  const noScope = await page.request.post("/mcp", {
    data: {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "list_products", arguments: {} },
    },
    headers: { ...mcpHeaders, ...authorization },
  });
  expect((await noScope.json()).result.isError).toBe(true);

  const missing = await callTool(page.request, "get_product", { product_id: 2_147_483_647 });
  expect(missing.result?.isError).toBe(true);
  expect(JSON.parse(missing.result?.content?.[0]?.text ?? "{}")).toEqual({
    error: { code: "NOT_FOUND", message: "product not found" },
  });

  await initializeMCP(page.request);

  const probe = await page.request.post("/mcp", {
    data: { jsonrpc: "2.0", id: 99, method: "tools/list", params: {} },
    headers: { ...mcpHeaders, ...authorization },
  });
  expect(probe.status()).toBe(200);
  const remaining = Number(probe.headers()["x-ratelimit-remaining"]);
  expect(remaining).toBeGreaterThan(0);

  const limitedResponses = await Promise.all(
    Array.from({ length: remaining + 1 }, (_, index) =>
      page.request.post("/mcp", {
        data: { jsonrpc: "2.0", id: 100 + index, method: "tools/list", params: {} },
        headers: { ...mcpHeaders, ...authorization },
      }),
    ),
  );
  expect(limitedResponses.filter((response) => response.status() === 200)).toHaveLength(remaining);
  const rateLimited = limitedResponses.find((response) => response.status() === 429);
  expect(rateLimited).toBeDefined();
  expect(rateLimited?.headers()["retry-after"]).toBeTruthy();
  expect(rateLimited?.headers()["x-ratelimit-remaining"]).toBe("0");
  await expect(rateLimited?.json()).resolves.toMatchObject({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Rate limit exceeded" },
  });
});
