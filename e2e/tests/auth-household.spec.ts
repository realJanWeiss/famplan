import { expect, test, type APIRequestContext } from "@playwright/test";

const mcpHeaders = {
  Accept: "application/json, text/event-stream",
  "Content-Type": "application/json",
};

async function initializeMCP(
  request: APIRequestContext,
  extraHeaders: Record<string, string> = {},
) {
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
    headers: { ...mcpHeaders, ...extraHeaders },
  });
  expect(response.status()).toBe(200);
}

async function callTool(
  request: APIRequestContext,
  name: string,
  args: Record<string, unknown>,
  extraHeaders: Record<string, string> = {},
) {
  const response = await request.post("/mcp", {
    data: {
      jsonrpc: "2.0",
      id: Date.now(),
      method: "tools/call",
      params: { name, arguments: args },
    },
    headers: { ...mcpHeaders, ...extraHeaders },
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
  const signInResponse = page.waitForResponse((response) =>
    response.url().includes("/api/auth/sign-in/username"),
  );
  await page.getByRole("button", { name: "Sign in" }).click();
  expect(await (await signInResponse).json()).not.toHaveProperty("token");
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
  const primaryHouseholdId = me.household.id as number;

  const provisioned = await callTool(page.request, "provision_user", {
    username: "maria",
    display_name: "Maria",
    password: "maria-password",
  });
  expect(provisioned).toMatchObject({
    user: { username: "maria", display_name: "Maria" },
    membership: { household_id: primaryHouseholdId, role: "member" },
  });
  const mariaLogin = await request.post("/api/auth/sign-in/username", {
    data: { username: "maria", password: "maria-password" },
  });
  expect(mariaLogin.status()).toBe(200);
  expect(await mariaLogin.json()).not.toHaveProperty("token");
  await initializeMCP(request);
  const mariaHouseholds = await callTool(request, "households", {});
  expect(mariaHouseholds.households).toHaveLength(1);
  expect(mariaHouseholds.households[0]).toMatchObject({ name: "Famplan Family" });

  const mariaLogout = await request.post("/api/auth/sign-out", {
    data: {},
    headers: { Origin: "http://127.0.0.1:5173" },
  });
  expect(mariaLogout.status()).toBe(200);

  const cookies = await page.context().cookies();
  const sessionCookie = cookies.find((cookie) => cookie.name.endsWith("session_token"));
  expect(sessionCookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });

  const secondHousehold = await callTool(page.request, "create_household", {
    name: "Jan Secondary Household",
    timezone: "Europe/Vienna",
  });
  expect(secondHousehold).toMatchObject({ name: "Jan Secondary Household", role: "owner" });

  await page.reload();
  const householdSelector = page.getByLabel("Switch household");
  await expect(householdSelector).toBeVisible();
  await householdSelector.selectOption(String(secondHousehold.id));
  await expect(
    page.getByRole("main").getByText("Jan Secondary Household", { exact: true }),
  ).toBeVisible();
  await householdSelector.selectOption(String(primaryHouseholdId));

  const issuedKey = await callTool(page.request, "create_api_key", { name: "MCP acceptance" });
  expect(issuedKey.secret).toMatch(/^fp_[A-Za-z0-9_-]{43}$/);
  expect(JSON.stringify(issuedKey)).not.toContain("key_hash");
  const authorization = { Authorization: `Bearer ${issuedKey.secret}` };

  await page.context().clearCookies();
  await initializeMCP(page.request, authorization);
  const apiKeyMe = await callTool(page.request, "me", {}, authorization);
  expect(apiKeyMe).toMatchObject({
    user: { username: "jan" },
    household: { name: "Famplan Family" },
  });
  const apiKeyMetadata = await callTool(page.request, "list_api_keys", {}, authorization);
  expect(JSON.stringify(apiKeyMetadata)).not.toContain(issuedKey.secret);
  expect(JSON.stringify(apiKeyMetadata)).not.toContain("key_hash");

  const apiKeyCrossHousehold = await page.request.post("/mcp", {
    data: { jsonrpc: "2.0", id: 5, method: "tools/list", params: {} },
    headers: {
      ...mcpHeaders,
      ...authorization,
      "X-Famplan-Household-ID": String(secondHousehold.id),
    },
  });
  expect(apiKeyCrossHousehold.status()).toBe(403);

  const lenaLogin = await request.post("/api/auth/sign-in/username", {
    data: { username: "lena", password: "lena-password" },
  });
  expect(lenaLogin.status()).toBe(200);
  await initializeMCP(request);
  const lenaHouseholds = await callTool(request, "households", {});
  expect(lenaHouseholds.households).toHaveLength(1);
  expect(lenaHouseholds.households[0]).toMatchObject({ name: "Famplan Family" });

  const invalidSession = await request.post("/mcp", {
    data: { jsonrpc: "2.0", id: 4, method: "tools/list", params: {} },
    headers: { ...mcpHeaders, Authorization: "Bearer invalid-session-token" },
  });
  expect(invalidSession.status()).toBe(401);

  const crossHousehold = await request.post("/mcp", {
    data: { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
    headers: { ...mcpHeaders, "X-Famplan-Household-ID": String(secondHousehold.id) },
  });
  expect(crossHousehold.status()).toBe(403);

  const revoked = await callTool(
    page.request,
    "revoke_api_key",
    { id: issuedKey.id },
    authorization,
  );
  expect(revoked).toMatchObject({ revoked: true, id: issuedKey.id });
  const revokedRequest = await page.request.post("/mcp", {
    data: { jsonrpc: "2.0", id: 3, method: "tools/list", params: {} },
    headers: { ...mcpHeaders, ...authorization },
  });
  expect(revokedRequest.status()).toBe(401);
});
