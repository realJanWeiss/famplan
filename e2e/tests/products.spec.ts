import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

async function tokenFromPage(page: Page) {
  return page.evaluate(() => window.localStorage.getItem("famplan.jwt"));
}

const mcpHeaders = (token: string) => ({
  Accept: "application/json, text/event-stream",
  Authorization: `Bearer ${token}`,
  "Content-Type": "application/json",
});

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
        clientInfo: { name: "famplan-products-e2e", version: "1.0" },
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
  return response.json();
}

test("Step 2 products share MCP and SPA behavior", async ({ page, request }) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Products", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Products", level: 1 })).toBeVisible();

  const token = await tokenFromPage(page);
  expect(token).toBeTruthy();
  const headers = await initializeMCP(request, token!);

  const units = await callTool(request, headers, "list_units", {});
  const unitCodes = JSON.parse(units.result.content[0].text).units.map(
    (unit: { code: string }) => unit.code,
  );
  expect(unitCodes).toContain("ml");

  const created = await callTool(request, headers, "create_product", {
    name: "  Olive   Oil ",
    default_unit_code: "ml",
  });
  const createdProduct = JSON.parse(created.result.content[0].text);
  expect(createdProduct).toMatchObject({
    name: "Olive Oil",
    normalized_name: "olive oil",
    default_unit_code: "ml",
  });

  const duplicate = await callTool(request, headers, "create_product", { name: "olive oil" });
  expect(duplicate.result.isError).toBe(true);

  await page.reload();
  await expect(page.getByText("Olive Oil", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit Olive Oil" }).click();
  await page.getByLabel("Product name").fill("Extra Virgin Olive Oil");
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page.getByText("Extra Virgin Olive Oil", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Archive Extra Virgin Olive Oil" }).click();
  await expect(page.getByText("No active products yet. Add the first one above.")).toBeVisible();
  await page.getByLabel("Show archived").check();
  await expect(page.getByText("Extra Virgin Olive Oil", { exact: true })).toBeVisible();
  await expect(page.getByText("Archived", { exact: true })).toBeVisible();
});
