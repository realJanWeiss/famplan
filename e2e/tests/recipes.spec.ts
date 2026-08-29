import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const mcpHeaders = (token: string) => ({
  Accept: "application/json, text/event-stream",
  Authorization: `Bearer ${token}`,
  "Content-Type": "application/json",
});

async function login(request: APIRequestContext, username: string, password: string) {
  const response = await request.post("/api/auth/login", { data: { username, password } });
  expect(response.status()).toBe(200);
  return (await response.json()).token as string;
}

async function initializeMCP(request: APIRequestContext, token: string) {
  const headers = mcpHeaders(token);
  const response = await request.post("/mcp", {
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "famplan-recipes-e2e", version: "1.0" },
      },
    },
    headers,
  });
  expect(response.status()).toBe(200);
  const sessionID = response.headers()["mcp-session-id"];
  expect(sessionID).toBeTruthy();
  const initialized = await request.post("/mcp", {
    data: { jsonrpc: "2.0", method: "notifications/initialized", params: {} },
    headers: { ...headers, "Mcp-Session-Id": sessionID! },
  });
  expect(initialized.status()).toBe(202);
  return { ...headers, "Mcp-Session-Id": sessionID! };
}

async function callTool(
  request: APIRequestContext,
  headers: Record<string, string>,
  name: string,
  args: Record<string, unknown>,
) {
  const response = await request.post("/mcp", {
    data: {
      jsonrpc: "2.0",
      id: Date.now(),
      method: "tools/call",
      params: { name, arguments: args },
    },
    headers,
  });
  expect(response.status()).toBe(200);
  const message = await response.json();
  expect(message.error).toBeUndefined();
  expect(message.result.isError).not.toBe(true);
  return JSON.parse(message.result.content[0].text) as Record<string, any>;
}

async function tokenFromPage(page: Page) {
  return page.evaluate(() => window.localStorage.getItem("famplan.jwt"));
}

test("Step 3 recipes share ordered contents and reviews across SPA, REST, and MCP", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Good to see you, Jan." })).toBeVisible();

  const janToken = await tokenFromPage(page);
  expect(janToken).toBeTruthy();
  const janMCP = await initializeMCP(request, janToken!);
  const productResponse = await request.post("/api/products", {
    data: { name: "Recipe test tomatoes" },
    headers: { Authorization: `Bearer ${janToken}` },
  });
  expect(productResponse.status()).toBe(201);
  const product = await productResponse.json();

  const created = await callTool(request, janMCP, "create_recipe", {
    name: "Family Tomato Pasta",
    servings: 4,
    ingredients: [
      { product_id: product.id, quantity_value: null, unit_code: null, optional: false },
    ],
    steps: [{ instruction: "Cook and serve." }],
  });
  expect(created.name).toBe("Family Tomato Pasta");
  expect(created.ingredients[0]).toMatchObject({
    product_id: product.id,
    quantity_value: null,
    unit_code: null,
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

  const lenaToken = await login(request, "lena", "lena-password");
  const lenaMCP = await initializeMCP(request, lenaToken);
  const reviewed = await callTool(request, lenaMCP, "review_recipe", {
    recipe_id: created.id,
    rating: 4,
    comment: "Good weeknight dinner.",
  });
  expect(reviewed.rating).toBe(4);

  const fetched = await callTool(request, janMCP, "get_recipe", { recipe_id: created.id });
  expect(fetched.reviews).toHaveLength(2);

  await callTool(request, janMCP, "delete_recipe", { recipe_id: created.id });
  await page.reload();
  await expect(page.getByText("No recipes yet. Add the first one above.")).toBeVisible();
});
