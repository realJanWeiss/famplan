import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { mcpHeaders } from "./helpers/mcp";

test("MCP clients discover OAuth, sign in, consent, refresh, and disconnect", async ({
  page,
  request,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const resourceMetadata = await request.get("/.well-known/oauth-protected-resource/mcp");
  expect(resourceMetadata.status()).toBe(200);
  const metadata = await resourceMetadata.json();
  expect(metadata.scopes_supported).toEqual(["mcp:tools"]);
  const issuer = new URL(metadata.authorization_servers[0]);
  const discovery = await request.get(`/.well-known/oauth-authorization-server${issuer.pathname}`);
  const provider = await discovery.json();
  expect(provider).not.toHaveProperty("client_id_metadata_document_supported");
  expect(provider.code_challenge_methods_supported).toContain("S256");
  expect(provider.registration_endpoint).toBeTruthy();

  const callback = `${origin}/oauth/test-callback`;
  await page.route("**/oauth/test-callback**", (route) =>
    route.fulfill({ body: "Returned to MCP client" }),
  );
  const register = await request.post("/api/auth/oauth2/register", {
    data: {
      client_name: "Browser OAuth acceptance",
      redirect_uris: [callback],
      token_endpoint_auth_method: "none",
      application_type: "native",
      grant_types: ["authorization_code", "refresh_token"],
    },
  });
  expect(register.status()).toBe(201);
  const client = await register.json();
  expect(client).not.toHaveProperty("client_secret");
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(24).toString("base64url");
  const authorize = new URL("/api/auth/oauth2/authorize", origin);
  authorize.search = new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: callback,
    response_type: "code",
    scope: "mcp:tools offline_access",
    resource: metadata.resource,
    state,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  }).toString();
  await page.goto(authorize.toString());
  await expect(page.getByRole("heading", { name: "Connect to Famplan" })).toBeVisible();
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Approve MCP access" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Browser OAuth acceptance" })).toBeVisible();
  await expect(page.getByText("Read and change data", { exact: false })).toBeVisible();
  const consentPanel = page.getByRole("region", { name: "Browser OAuth acceptance" });
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const heading = await consentPanel.getByRole("heading").boundingBox();
    const permissions = await consentPanel.getByRole("list").boundingBox();
    const approve = await consentPanel
      .getByRole("button", { name: "Approve access" })
      .boundingBox();
    const deny = await consentPanel.getByRole("button", { name: "Deny" }).boundingBox();
    const panel = await consentPanel.boundingBox();
    expect(heading!.y + heading!.height).toBeLessThanOrEqual(permissions!.y);
    expect(permissions!.y + permissions!.height).toBeLessThanOrEqual(approve!.y);
    expect(approve!.y).toBe(deny!.y);
    expect(approve!.x + approve!.width).toBeLessThanOrEqual(deny!.x);
    expect(deny!.x + deny!.width).toBeLessThanOrEqual(panel!.x + panel!.width);
    expect(deny!.y + deny!.height).toBeLessThanOrEqual(panel!.y + panel!.height);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  const signedConsentUrl = page.url();
  await page.getByRole("button", { name: "Approve access" }).click();
  await expect(page).toHaveURL(/\/oauth\/test-callback\?.*code=/);
  const returned = new URL(page.url());
  expect(returned.searchParams.get("state")).toBe(state);
  expect(returned.searchParams.get("iss")).toBe(provider.issuer);
  const exchange = {
    grant_type: "authorization_code",
    client_id: client.client_id,
    redirect_uri: callback,
    code: returned.searchParams.get("code")!,
    code_verifier: verifier,
    resource: metadata.resource,
  };
  const tokenResponse = await request.post("/api/auth/oauth2/token", { form: exchange });
  expect(tokenResponse.status()).toBe(200);
  const tokens = await tokenResponse.json();
  expect(tokens.token_type.toLowerCase()).toBe("bearer");
  expect(tokens.refresh_token).toBeTruthy();
  const bearer = { Authorization: `Bearer ${tokens.access_token}` };
  const me = await request.post("/mcp", {
    headers: { ...mcpHeaders, ...bearer },
    data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "me", arguments: {} } },
  });
  expect(me.status()).toBe(200);
  expect(JSON.parse((await me.json()).result.content[0].text).user.username).toBe("jan");
  const refreshed = await request.post("/api/auth/oauth2/token", {
    form: {
      grant_type: "refresh_token",
      client_id: client.client_id,
      refresh_token: tokens.refresh_token,
      resource: metadata.resource,
    },
  });
  expect(refreshed.status()).toBe(200);
  const renewed = await refreshed.json();
  expect(renewed.refresh_token).not.toBe(tokens.refresh_token);

  const tampered = new URL(signedConsentUrl);
  tampered.searchParams.set("scope", "offline_access");
  await page.goto(tampered.toString());
  await expect(
    page.getByText("This authorization request is unavailable.", { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve access" })).toHaveCount(0);

  // Keep a second code unexchanged when the user revokes the grant.
  await page.goto(authorize.toString());
  await expect(page).toHaveURL(/\/oauth\/test-callback\?.*code=/);
  const pendingExchange = {
    ...exchange,
    code: new URL(page.url()).searchParams.get("code")!,
  };

  await page.goto("/app/mcp");
  const connection = page.locator("li").filter({ hasText: "Browser OAuth acceptance" });
  await connection.getByRole("button", { name: "Disconnect" }).click();
  await expect(connection).toHaveCount(0);
  const revoked = await request.post("/mcp", {
    headers: { ...mcpHeaders, ...bearer },
    data: { jsonrpc: "2.0", id: 2, method: "tools/list" },
  });
  expect(revoked.status()).toBe(401);
  const revokedRefresh = await request.post("/api/auth/oauth2/token", {
    form: {
      grant_type: "refresh_token",
      client_id: client.client_id,
      refresh_token: renewed.refresh_token,
      resource: metadata.resource,
    },
  });
  expect(revokedRefresh.status()).toBe(400);
  expect((await request.post("/api/auth/oauth2/token", { form: exchange })).status()).toBe(400);

  // A fresh grant must allow its new code while rejecting the old pending one.
  await page.goto(authorize.toString());
  await expect(page.getByRole("button", { name: "Approve access" })).toBeVisible();
  await page.getByRole("button", { name: "Approve access" }).click();
  await expect(page).toHaveURL(/\/oauth\/test-callback\?.*code=/);
  const reconnectedExchange = {
    ...exchange,
    code: new URL(page.url()).searchParams.get("code")!,
  };
  const staleCodeResponse = await request.post("/api/auth/oauth2/token", {
    form: pendingExchange,
  });
  expect(staleCodeResponse.status()).toBe(400);
  expect((await staleCodeResponse.json()).error).toBe("invalid_grant");
  const reconnectedResponse = await request.post("/api/auth/oauth2/token", {
    form: reconnectedExchange,
  });
  expect(reconnectedResponse.status()).toBe(200);
  const reconnectedTokens = await reconnectedResponse.json();
  // Reconsent must never restore the already-issued token either.
  const staleAccess = await request.post("/mcp", {
    headers: { ...mcpHeaders, ...bearer },
    data: { jsonrpc: "2.0", id: 4, method: "tools/list" },
  });
  expect(staleAccess.status()).toBe(401);
  const reconnected = await request.post("/mcp", {
    headers: { ...mcpHeaders, Authorization: `Bearer ${reconnectedTokens.access_token}` },
    data: { jsonrpc: "2.0", id: 3, method: "tools/list" },
  });
  expect(reconnected.status()).toBe(200);

  authorize.searchParams.set("prompt", "consent");
  await page.goto(authorize.toString());
  await expect(page.getByRole("button", { name: "Deny" })).toBeVisible();
  await page.getByRole("button", { name: "Deny" }).click();
  await expect(page).toHaveURL(/error=access_denied/);
  expect(new URL(page.url()).searchParams.get("state")).toBe(state);
});

test("OAuth rejects wrong PKCE, redirect mismatches, and code reuse with active consent", async ({
  page,
  request,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const metadataResponse = await request.get("/.well-known/oauth-protected-resource/mcp");
  expect(metadataResponse.status()).toBe(200);
  const resource = (await metadataResponse.json()).resource;
  const callback = `${origin}/oauth/test-callback`;
  await page.route("**/oauth/test-callback**", (route) => route.fulfill({ body: "Callback" }));
  const registered = await request.post("/api/auth/oauth2/register", {
    data: {
      client_name: "OAuth rejection tests",
      redirect_uris: [callback],
      token_endpoint_auth_method: "none",
      application_type: "native",
      grant_types: ["authorization_code", "refresh_token"],
    },
  });
  expect(registered.status()).toBe(201);
  const client = await registered.json();
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();

  async function pendingCode(approve = false) {
    const verifier = randomBytes(32).toString("base64url");
    const authorize = new URL("/api/auth/oauth2/authorize", origin);
    authorize.search = new URLSearchParams({
      client_id: client.client_id,
      redirect_uri: callback,
      response_type: "code",
      scope: "mcp:tools offline_access",
      resource,
      state: randomBytes(24).toString("base64url"),
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    }).toString();
    await page.goto(authorize.toString());
    if (approve) {
      await expect(page).toHaveURL(/\/oauth\/consent\?/);
      await page.getByRole("button", { name: "Approve access" }).click();
    }
    await expect(page).toHaveURL(/\/oauth\/test-callback\?.*code=/);
    return {
      grant_type: "authorization_code",
      client_id: client.client_id,
      redirect_uri: callback,
      code: new URL(page.url()).searchParams.get("code")!,
      code_verifier: verifier,
      resource,
    };
  }

  const initial = await request.post("/api/auth/oauth2/token", { form: await pendingCode(true) });
  expect(initial.status()).toBe(200);
  const tokens = await initial.json();

  const wrongPkce = await request.post("/api/auth/oauth2/token", {
    form: { ...(await pendingCode()), code_verifier: randomBytes(32).toString("base64url") },
  });
  expect(wrongPkce.status()).toBe(401);
  const pkceError = await wrongPkce.json();
  expect(pkceError.error).toBe("invalid_request");
  expect(pkceError).not.toHaveProperty("access_token");
  expect(pkceError).not.toHaveProperty("refresh_token");

  const wrongRedirect = await request.post("/api/auth/oauth2/token", {
    form: { ...(await pendingCode()), redirect_uri: `${origin}/oauth/other-callback` },
  });
  expect(wrongRedirect.status()).toBe(400);
  const redirectError = await wrongRedirect.json();
  expect(redirectError.error).toBe("invalid_grant");
  expect(redirectError).not.toHaveProperty("access_token");
  expect(redirectError).not.toHaveProperty("refresh_token");

  const exchange = await pendingCode();
  expect((await request.post("/api/auth/oauth2/token", { form: exchange })).status()).toBe(200);
  const reused = await request.post("/api/auth/oauth2/token", { form: exchange });
  expect(reused.status()).toBe(400);
  const reuseError = await reused.json();
  expect(reuseError.error).toBe("invalid_grant");
  expect(reuseError).not.toHaveProperty("access_token");
  expect(reuseError).not.toHaveProperty("refresh_token");

  // These failures happen while consent is active; existing access still works.
  const active = await request.post("/mcp", {
    headers: { ...mcpHeaders, Authorization: `Bearer ${tokens.access_token}` },
    data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
  });
  expect(active.status()).toBe(200);
  await page.goto("/app/mcp");
  const connection = page.locator("li").filter({ hasText: "OAuth rejection tests" });
  await expect(connection).toBeVisible();
  await connection.getByRole("button", { name: "Disconnect" }).click();
  await expect(connection).toHaveCount(0);
});
