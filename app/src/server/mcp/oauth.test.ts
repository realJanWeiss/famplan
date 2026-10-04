import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { createTestDatabase } from "../../test/database";
import { getMcpContext } from "./oauth";

const mocks = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("../db/client", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getDb: mocks.getDb,
}));
const testEnv = env as unknown as Record<string, unknown>;
let database: ReturnType<typeof createTestDatabase>;
let keys: Awaited<ReturnType<typeof generateKeyPair>>;
const origin = "https://famplan.example.com";

beforeEach(async () => {
  Object.assign(testEnv, { BETTER_AUTH_URL: origin, BETTER_AUTH_SECRET: "x".repeat(32) });
  database = createTestDatabase();
  mocks.getDb.mockReturnValue(database.ctx.db);
  keys = await generateKeyPair("ES256");
  const publicKey = JSON.stringify(await exportJWK(keys.publicKey));
  database.sqlite
    .prepare(
      "INSERT INTO jwks(id,public_key,private_key,created_at,alg) VALUES('key',?,'unused',0,'ES256')",
    )
    .run(publicKey);
  database.sqlite.exec(`
    INSERT INTO user(id,name,email,username,created_at,updated_at) VALUES('u','User','u@local','user',0,0);
    INSERT INTO oauth_client(id,client_id,name,redirect_uris,disabled) VALUES('client','client-id','Client','[]',0);
    INSERT INTO oauth_consent(id,client_id,user_id,scopes,created_at,updated_at) VALUES('grant','client-id','u','["mcp:tools"]',0,0);
  `);
});
afterEach(() => {
  vi.useRealTimers();
  for (const key of Object.keys(testEnv)) delete testEnv[key];
});

async function token(overrides: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    sub: "u",
    client_id: "client-id",
    famplan_grant_id: "grant",
    scope: "mcp:tools",
    iss: `${origin}/api/auth`,
    aud: `${origin}/mcp`,
    iat: now,
    exp: now + 900,
    ...overrides,
  })
    .setProtectedHeader({ alg: "ES256", kid: "key" })
    .sign(keys.privateKey);
}
const request = (accessToken?: string, extra?: HeadersInit) =>
  new Request(`${origin}/mcp`, {
    method: "POST",
    headers: { ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}), ...extra },
  });

async function challenged(response: Awaited<ReturnType<typeof getMcpContext>>, status = 401) {
  expect(response).toBeInstanceOf(Response);
  const result = response as Response;
  expect(result.status).toBe(status);
  expect(result.headers.get("www-authenticate")).toContain(
    `${origin}/.well-known/oauth-protected-resource/mcp`,
  );
  return result;
}

describe("MCP OAuth boundary", () => {
  it("resolves a signed resource-bound token without fetching the Worker", async () => {
    const result = await getMcpContext(request(await token()));
    expect(result).not.toBeInstanceOf(Response);
    if (result instanceof Response) throw new Error(await result.text());
    expect(result.identity).toMatchObject({
      userId: "u",
      credential: { kind: "oauth" },
      membership: null,
    });
  });

  it.each([
    { iss: "https://attacker.example/api/auth" },
    { aud: "https://other-resource.example/mcp" },
    { exp: 1 },
    { client_id: "other-client" },
    { sub: "other-user" },
  ])("rejects invalid claims: %j", async (claims) => {
    await challenged(await getMcpContext(request(await token(claims))));
  });

  it("challenges insufficient scope with 403", async () => {
    const response = await challenged(
      await getMcpContext(request(await token({ scope: "offline_access" }))),
      403,
    );
    expect(response.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
  });

  it("requires proof for a DPoP-bound token", async () => {
    const response = await getMcpContext(request(await token({ cnf: { jkt: "bound-key" } })));
    expect(response).toBeInstanceOf(Response);
    expect((response as Response).status).toBe(401);
  });

  it("rejects manual keys, session bearer tokens, and cookie-only requests", async () => {
    for (const credential of [undefined, "fp_old-key", "session-token"]) {
      await challenged(
        await getMcpContext(
          request(credential, { Cookie: "better-auth.session_token=browser-cookie" }),
        ),
      );
    }
  });

  it.each(["consent", "account", "client"])(
    "rejects existing JWTs when %s access is revoked",
    async (kind) => {
      const accessToken = await token();
      if (kind === "consent") database.sqlite.exec("DELETE FROM oauth_consent");
      if (kind === "account") database.sqlite.exec("UPDATE user SET disabled_at=1");
      if (kind === "client") database.sqlite.exec("UPDATE oauth_client SET disabled=1");
      await challenged(await getMcpContext(request(accessToken)));
    },
  );

  it.each([0, 2000])(
    "rejects old JWTs after reconnecting %i milliseconds later while accepting the new grant",
    async (delay) => {
      vi.useFakeTimers({ toFake: ["Date"] });
      const issuedAt = Math.floor(Date.now() / 1000) * 1000 + 100;
      vi.setSystemTime(issuedAt);
      database.sqlite.prepare("UPDATE oauth_consent SET created_at=?").run(issuedAt);
      const oldToken = await token();
      expect(await getMcpContext(request(oldToken))).not.toBeInstanceOf(Response);

      vi.setSystemTime(issuedAt + delay);
      database.sqlite.exec("DELETE FROM oauth_consent");
      database.sqlite
        .prepare(`INSERT INTO oauth_consent(id,client_id,user_id,scopes,created_at,updated_at)
          VALUES('reconnected-grant','client-id','u','["mcp:tools"]',?,?)`)
        .run(issuedAt + delay, issuedAt + delay);

      await challenged(await getMcpContext(request(oldToken)));
      const newToken = await token({ famplan_grant_id: "reconnected-grant" });
      expect(await getMcpContext(request(newToken))).not.toBeInstanceOf(Response);
    },
  );
});
