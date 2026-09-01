import { expect, test, type APIRequestContext } from "@playwright/test";

const mcpHeaders = {
  Accept: "application/json, text/event-stream",
  "Content-Type": "application/json",
};

async function initializeMCP(request: APIRequestContext) {
  const response = await request.post("/mcp", {
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "famplan-e2e", version: "1.0" },
      },
    },
    headers: mcpHeaders,
  });
  expect(response.status()).toBe(200);
}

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
  return JSON.parse(message.result.content[0].text) as Record<string, any>;
}

test("Better Auth sessions protect the Start app and MCP", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Famplan");
  await expect(page.getByRole("heading", { name: "Sign in to your household." })).toBeVisible();

  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  const unauthenticatedMcp = await request.post("/mcp", {
    data: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
    headers: mcpHeaders,
  });
  expect(unauthenticatedMcp.status()).toBe(401);

  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Good to see you, Jan." })).toBeVisible();
  await expect(page.getByRole("main").getByText("Famplan Family", { exact: true })).toBeVisible();

  const sessionResponse = await page.request.get("/api/auth/get-session");
  expect(sessionResponse.status()).toBe(200);
  expect((await sessionResponse.json()).user.username).toBe("jan");

  await initializeMCP(page.request);
  const me = await callTool(page.request, "me", {});
  expect(me).toMatchObject({
    user: { username: "jan" },
    household: { name: "Famplan Family" },
  });

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in to your household." })).toBeVisible();
});
