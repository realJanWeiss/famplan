import { expect, test } from "@playwright/test";
import { callTool, initializeMCP, mcpHeaders, toolData } from "./helpers/mcp";

test("Better Auth sessions protect the Start app and MCP", async ({ page, request, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.goto("/");
  await expect(page).toHaveTitle("Famplan");
  await expect(page.getByRole("heading", { name: "Sign in to Famplan." })).toBeVisible();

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

  const sessionResponse = await page.request.get("/api/auth/get-session");
  expect(sessionResponse.status()).toBe(200);
  expect((await sessionResponse.json()).user.username).toBe("jan");

  await initializeMCP(page.request);
  const me = toolData<Record<string, any>>(await callTool(page.request, "me", {}));
  expect(me).toMatchObject({
    user: { username: "jan" },
    households: expect.arrayContaining([expect.objectContaining({ name: "Famplan Family" })]),
  });
  expect(me.household).toBeNull();
  const primaryHouseholdId = me.households[0].id as number;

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
  await expect(page.getByRole("complementary").getByText("Jan Secondary Household")).toBeVisible();
  await page.getByRole("button", { name: "Household menu" }).click();
  await householdSelector.click();
  await page.getByRole("option", { name: "Famplan Family", exact: true }).click();
  await expect(page.getByRole("complementary").getByText("Famplan Family")).toBeVisible();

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
    households: expect.arrayContaining([expect.objectContaining({ name: "Famplan Family" })]),
  });
  const switchedKeyMe = toolData<Record<string, any>>(
    await callTool(page.request, "me", { household_id: secondHousehold.id }, authorization),
  );
  expect(switchedKeyMe.household.id).toBe(secondHousehold.id);
  const deniedKeyHousehold = await callTool(
    page.request,
    "household",
    { household_id: 999999 },
    authorization,
  );
  expect(deniedKeyHousehold.result?.isError).toBe(true);

  // Transport headers cannot override a tool's explicit household argument.
  const explicitKeyMe = toolData<Record<string, any>>(
    await callTool(
      page.request,
      "me",
      { household_id: primaryHouseholdId },
      {
        ...authorization,
        "X-Famplan-Household-ID": String(secondHousehold.id),
      },
    ),
  );
  expect(explicitKeyMe.household.id).toBe(primaryHouseholdId);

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

  const crossHousehold = await callTool(request, "household", { household_id: secondHousehold.id });
  expect(crossHousehold.result?.isError).toBe(true);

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

test("an account can sign in and manage keys before joining a household", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("alex");
  await page.getByLabel("Password").fill("alex-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Create your household" })).toBeVisible();
  await expect(page.getByText("Signed in as Alex")).toBeVisible();

  await initializeMCP(page.request);
  const account = toolData<Record<string, any>>(await callTool(page.request, "me", {}));
  expect(account).toMatchObject({
    user: { username: "alex" },
    household: null,
    membership: null,
    households: [],
  });
  const denied = await callTool(page.request, "household", { household_id: 1 });
  expect(denied.result?.isError).toBe(true);
  await page.goto("/app/products");
  await expect(page.getByRole("heading", { name: "Create your household" })).toBeVisible();

  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Account key");
  await page.getByRole("button", { name: "Create key" }).click();
  const secret = await page.locator("code").filter({ hasText: /^fp_/ }).first().textContent();
  expect(secret).toBeTruthy();
  const authorization = { Authorization: `Bearer ${secret}` };
  await initializeMCP(request, authorization);
  expect(
    toolData<Record<string, any>>(await callTool(request, "me", {}, authorization)).household,
  ).toBeNull();
  const deniedHousehold = await callTool(request, "household", { household_id: 1 }, authorization);
  expect(deniedHousehold.result?.isError).toBe(true);

  await page.getByLabel("Household name").fill("Alex Household");
  await page.getByLabel("Timezone").fill("Europe/Vienna");
  await page.getByRole("button", { name: "Create household" }).click();
  await expect(page.getByRole("heading", { name: "Today", level: 1, exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Today", level: 1, exact: true })).toBeVisible();
  const afterCreation = toolData<Record<string, any>>(
    await callTool(request, "me", {}, authorization),
  );
  const joined = toolData<Record<string, any>>(
    await callTool(request, "me", { household_id: afterCreation.households[0].id }, authorization),
  );
  expect(joined).toMatchObject({
    household: { name: "Alex Household" },
    membership: { role: "owner" },
  });
  await page.goto("/app/products");
  await page.getByRole("button", { name: "+ Add product", exact: true }).click();
  await page.getByLabel("Product name").fill("Automatic household product");
  await page.getByRole("button", { name: "Add product", exact: true }).click();
  await expect(page.getByText("Automatic household product", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Automatic household product", { exact: true })).toBeVisible();
  await page.goto("/app/mcp");
  await expect(page.locator("li").filter({ hasText: "Account key" })).toBeVisible();
  await page.getByRole("button", { name: "Household menu" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in to Famplan." })).toBeVisible();
});
