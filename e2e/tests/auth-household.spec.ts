import { expect, test } from "@playwright/test";
import { callTool, initializeMCP, mcpHeaders, toolData } from "./helpers/mcp";

test("Better Auth sessions protect the Start app and MCP", async ({ page, request, baseURL }) => {
  const origin = new URL(baseURL!).origin;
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
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await expect(page.getByRole("main").getByText("Famplan Family", { exact: true })).toBeVisible();

  const sessionResponse = await page.request.get("/api/auth/get-session");
  expect(sessionResponse.status()).toBe(200);
  expect((await sessionResponse.json()).user.username).toBe("jan");

  await initializeMCP(page.request);
  const me = toolData<Record<string, any>>(await callTool(page.request, "me", {}));
  expect(me).toMatchObject({
    user: { username: "jan" },
    household: { name: "Famplan Family" },
  });
  const primaryHouseholdId = me.household.id as number;

  const unauthenticatedProvision = await request.post("/api/users", {
    data: {
      username: "unauthorized",
      display_name: "Unauthorized",
      password: "unauthorized-password",
    },
    headers: { Origin: origin },
  });
  expect(unauthenticatedProvision.status()).toBe(401);

  const provisionResponse = await page.request.post("/api/users", {
    data: {
      username: "maria",
      display_name: "Maria",
      password: "maria-password",
    },
    headers: { Origin: origin },
  });
  expect(provisionResponse.status()).toBe(201);
  const provisioned = (await provisionResponse.json()) as Record<string, any>;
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
  const mariaHouseholds = toolData<Record<string, any>>(await callTool(request, "households", {}));
  expect(mariaHouseholds.households).toHaveLength(1);
  expect(mariaHouseholds.households[0]).toMatchObject({ name: "Famplan Family" });

  const memberProvision = await request.post("/api/users", {
    data: {
      username: "forbidden",
      display_name: "Forbidden",
      password: "forbidden-password",
    },
    headers: { Origin: origin },
  });
  expect(memberProvision.status()).toBe(403);

  const mariaLogout = await request.post("/api/auth/sign-out", {
    data: {},
    headers: { Origin: origin },
  });
  expect(mariaLogout.status()).toBe(200);

  const cookies = await page.context().cookies();
  const sessionCookie = cookies.find((cookie) => cookie.name.endsWith("session_token"));
  expect(sessionCookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });

  const secondHousehold = toolData<Record<string, any>>(
    await callTool(page.request, "create_household", {
      name: "Jan Secondary Household",
      timezone: "Europe/Vienna",
    }),
  );
  expect(secondHousehold).toMatchObject({ name: "Jan Secondary Household", role: "owner" });

  await page.reload();
  await page.getByRole("button", { name: "Household menu" }).click();
  const householdSelector = page.getByRole("combobox", { name: "Switch household" });
  await expect(householdSelector).toBeVisible();
  await householdSelector.click();
  await page.getByRole("option", { name: "Jan Secondary Household", exact: true }).click();
  await expect(
    page.getByRole("main").getByText("Jan Secondary Household", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Household menu" }).click();
  await householdSelector.click();
  await page.getByRole("option", { name: "Famplan Family", exact: true }).click();

  await page.getByRole("button", { name: "Household menu" }).click();
  await page.getByRole("link", { name: "MCP access" }).click();
  await expect(page.getByRole("heading", { name: "MCP access" })).toBeVisible();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("MCP acceptance");
  await page.getByRole("button", { name: "Create key" }).click();
  const secret = await page.locator("code").filter({ hasText: "fp_" }).first().textContent();
  expect(secret).toBeTruthy();
  if (!secret) throw new Error("The MCP key was not created");
  const issuedKey = { secret };
  expect(issuedKey.secret).toMatch(/^fp_[A-Za-z0-9_-]{43}$/);
  expect(JSON.stringify(issuedKey)).not.toContain("key_hash");
  const authorization = { Authorization: `Bearer ${issuedKey.secret}` };

  await page.context().clearCookies();
  await initializeMCP(page.request, authorization);
  const apiKeyMe = toolData<Record<string, any>>(
    await callTool(page.request, "me", {}, authorization),
  );
  expect(apiKeyMe).toMatchObject({
    user: { username: "jan" },
    household: { name: "Famplan Family" },
  });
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
  const lenaHouseholds = toolData<Record<string, any>>(await callTool(request, "households", {}));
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

  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await page.goto("/app/mcp");
  await expect(page.getByRole("heading", { name: "MCP access" })).toBeVisible();
  const createdKey = page.locator("li").filter({ hasText: "MCP acceptance" });
  await expect(createdKey).toBeVisible();
  const revokeButton = createdKey.getByRole("button", { name: "Revoke" });
  await revokeButton.click();
  await expect(revokeButton).toBeDisabled();
  await expect(revokeButton).toBeEnabled();

  const revokedRequest = await page.request.post("/mcp", {
    data: { jsonrpc: "2.0", id: 3, method: "tools/list", params: {} },
    headers: { ...mcpHeaders, ...authorization },
  });
  expect(revokedRequest.status()).toBe(401);
});
