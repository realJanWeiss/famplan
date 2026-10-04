import { createHash, randomBytes } from "node:crypto";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { decodeJwt } from "jose";
import { createTestDatabase } from "../test/database";
import { createAuth } from "./auth";

const origin = "https://famplan.example.com";
const resource = `${origin}/mcp`;
const callback = `${origin}/oauth/test-callback`;
const testEnv = env as unknown as Record<string, unknown>;
let database: ReturnType<typeof createTestDatabase>;
let auth: ReturnType<typeof createAuth>;
let clientId: string;

async function exchangeToken(body: Record<string, string>) {
  return auth.handler(
    new Request(`${origin}/api/auth/oauth2/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(body),
    }),
  );
}

beforeEach(async () => {
  Object.assign(testEnv, { BETTER_AUTH_URL: origin, BETTER_AUTH_SECRET: "x".repeat(32) });
  database = createTestDatabase();
  database.sqlite.exec(`
    INSERT INTO user(id,name,email,username,created_at,updated_at)
      VALUES('u','User','u@local','user',0,0);
    INSERT INTO session(id,token,user_id,expires_at,created_at,updated_at)
      VALUES('session','session-token','u',${Date.now() + 86400000},0,0);
  `);
  auth = createAuth(database.ctx.db);
  const registered = await auth.handler(
    new Request(`${origin}/api/auth/oauth2/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "Token integration tests",
        redirect_uris: [callback],
        token_endpoint_auth_method: "none",
        application_type: "native",
        grant_types: ["authorization_code", "refresh_token"],
      }),
    }),
  );
  expect(registered.status).toBe(201);
  clientId = (await registered.json()).client_id;
  database.sqlite
    .prepare(`INSERT INTO oauth_consent(id,client_id,user_id,scopes,resources,created_at,updated_at)
      VALUES('grant',?,'u','["mcp:tools","offline_access"]',?,0,0)`)
    .run(clientId, JSON.stringify([resource]));
});

afterEach(() => {
  vi.useRealTimers();
  for (const key of Object.keys(testEnv)) delete testEnv[key];
});

async function pendingCode() {
  const code = randomBytes(24).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const { internalAdapter } = await auth.$context;
  // Match the installed provider's verification format and ten-minute lifetime.
  // The token endpoint, adapter, PKCE checks, and signing all run without mocks.
  await internalAdapter.createVerificationValue({
    identifier: createHash("sha256").update(code).digest("base64url"),
    value: JSON.stringify({
      type: "authorization_code",
      userId: "u",
      sessionId: "session",
      resource: [resource],
      query: {
        client_id: clientId,
        redirect_uri: callback,
        scope: "mcp:tools offline_access",
        code_challenge_method: "S256",
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      },
    }),
    expiresAt: new Date(Date.now() + 600000),
  });
  return {
    grant_type: "authorization_code",
    client_id: clientId,
    redirect_uri: callback,
    code,
    code_verifier: verifier,
    resource,
  };
}

it("binds issued and refreshed access tokens to the current consent ID", async () => {
  const response = await exchangeToken(await pendingCode());
  expect(response.status).toBe(200);
  const tokens = await response.json();
  expect(decodeJwt(tokens.access_token).famplan_grant_id).toBe("grant");
  const refreshed = await exchangeToken({
    grant_type: "refresh_token",
    client_id: clientId,
    refresh_token: tokens.refresh_token,
    resource,
  });
  expect(refreshed.status).toBe(200);
  expect(decodeJwt((await refreshed.json()).access_token).famplan_grant_id).toBe("grant");
});

it("rejects an expired code while accepting a fresh code for the still-active consent", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const exchange = await pendingCode();
  vi.setSystemTime(Date.now() + 601000);
  const response = await exchangeToken(exchange);
  expect(response.status).toBe(400);
  const error = await response.json();
  expect(error.error).toBe("invalid_grant");
  expect(error).not.toHaveProperty("access_token");
  expect(error).not.toHaveProperty("refresh_token");
  expect((await exchangeToken(await pendingCode())).status).toBe(200);
});
