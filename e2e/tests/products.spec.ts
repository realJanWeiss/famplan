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
  return response.json();
}

test("products share MCP and browser behavior", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Products", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Products", level: 1 })).toBeVisible();

  const units = await callTool(page.request, "list_units", {});
  expect(
    JSON.parse(units.result.content[0].text).units.map((unit: { code: string }) => unit.code),
  ).toContain("ml");

  const created = await callTool(page.request, "create_product", {
    name: "  Olive   Oil ",
    default_unit_code: "ml",
  });
  const createdProduct = JSON.parse(created.result.content[0].text);
  expect(createdProduct).toMatchObject({
    name: "Olive Oil",
    normalized_name: "olive oil",
    default_unit_code: "ml",
  });

  const duplicate = await callTool(page.request, "create_product", { name: "olive oil" });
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
