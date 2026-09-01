import { expect, test, type APIRequestContext } from "@playwright/test";

const mcpHeaders = {
  Accept: "application/json, text/event-stream",
  "Content-Type": "application/json",
};

async function callTool(request: APIRequestContext, name: string, args: Record<string, unknown>) {
  const response = await request.post("/mcp", {
    data: {
      jsonrpc: "2.0",
      id: Date.now(),
      method: "tools/call",
      params: { name, arguments: args },
    },
    headers: mcpHeaders,
  });
  expect(response.status()).toBe(200);
  const message = await response.json();
  expect(message.error).toBeUndefined();
  expect(message.result.isError).not.toBe(true);
  return JSON.parse(message.result.content[0].text) as Record<string, any>;
}

test("recipes share ordered contents and reviews across MCP and browser", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Good to see you, Jan." })).toBeVisible();

  const productResult = await callTool(page.request, "create_product", {
    name: "Recipe test tomatoes",
  });
  const product = productResult as { id: number };

  const created = await callTool(page.request, "create_recipe", {
    name: "Family Tomato Pasta",
    servings: 4,
    ingredients: [
      { product_id: product.id, quantity_value: null, unit_code: null, optional: false },
    ],
    steps: [{ instruction: "Cook and serve." }],
  });
  expect(created).toMatchObject({
    name: "Family Tomato Pasta",
    ingredients: [{ product_id: product.id, quantity_value: null, unit_code: null }],
  });

  await page.goto("/app/recipes");
  await expect(page.getByRole("heading", { name: "Recipes", exact: true })).toBeVisible();
  await expect(page.getByText("Family Tomato Pasta", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit Family Tomato Pasta" }).click();
  await page.getByLabel("Recipe name").fill("Family Tomato Pasta Updated");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Family Tomato Pasta Updated", { exact: true })).toBeVisible();

  await page.getByLabel("Comment").fill("The whole family loved it.");
  await page.getByRole("button", { name: "Add review" }).click();
  await expect(page.getByText("The whole family loved it.")).toBeVisible();

  await callTool(page.request, "delete_recipe", { recipe_id: created.id });
  await page.reload();
  await expect(page.getByText("No recipes yet. Add the first one above.")).toBeVisible();
});
