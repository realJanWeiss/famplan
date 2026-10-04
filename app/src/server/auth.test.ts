import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  betterAuth: vi.fn((options: unknown) => options),
  drizzleAdapter: vi.fn(() => "database-adapter"),
  username: vi.fn(() => "username-plugin"),
}));

vi.mock("better-auth", () => ({ betterAuth: mocks.betterAuth }));
vi.mock("better-auth/adapters/drizzle", () => ({ drizzleAdapter: mocks.drizzleAdapter }));
vi.mock("better-auth/plugins", () => ({
  username: mocks.username,
  jwt: vi.fn(() => "jwt-plugin"),
}));
vi.mock("./oauth-network", () => ({ fetchClientMetadataResource: vi.fn() }));

import { createAuth } from "./auth";

const testEnv = env as Env & Record<string, string | undefined>;

function setEnvironment(values: Record<string, string>) {
  Object.assign(testEnv, values);
}

beforeEach(() => {
  mocks.betterAuth.mockClear();
  mocks.drizzleAdapter.mockClear();
  mocks.username.mockClear();
});

afterEach(() => {
  for (const key of Object.keys(testEnv)) {
    delete testEnv[key];
  }
});

describe("createAuth", () => {
  it.each([undefined, "too-short"])("rejects a missing or weak secret", (secret) => {
    setEnvironment({
      BETTER_AUTH_URL: "https://famplan.example.com",
      ...(secret === undefined ? {} : { BETTER_AUTH_SECRET: secret }),
    });
    expect(() => createAuth({} as never)).toThrow(
      "BETTER_AUTH_SECRET must be configured with at least 32 characters",
    );
    expect(mocks.betterAuth).not.toHaveBeenCalled();
  });

  it.each([
    "http://famplan.example.com",
    "https://user:password@famplan.example.com",
    "https://famplan.example.com/path",
  ])("rejects an unsafe production base URL: %s", (baseURL) => {
    setEnvironment({ BETTER_AUTH_SECRET: "x".repeat(32), BETTER_AUTH_URL: baseURL });
    expect(() => createAuth({} as never)).toThrow();
    expect(mocks.betterAuth).not.toHaveBeenCalled();
  });

  it("rejects non-HTTPS trusted origins in production", () => {
    setEnvironment({
      BETTER_AUTH_SECRET: "x".repeat(32),
      BETTER_AUTH_URL: "https://famplan.example.com",
      BETTER_AUTH_TRUSTED_ORIGINS: "http://admin.example.com",
    });
    expect(() => createAuth({} as never)).toThrow(
      "BETTER_AUTH_TRUSTED_ORIGINS must use HTTPS outside local development",
    );
    expect(mocks.betterAuth).not.toHaveBeenCalled();
  });

  it("enables production cookie, origin, sign-up, and rate-limit protections", () => {
    setEnvironment({
      BETTER_AUTH_SECRET: "x".repeat(32),
      BETTER_AUTH_URL: "https://famplan.example.com",
      BETTER_AUTH_TRUSTED_ORIGINS: "https://admin.example.com",
    });

    createAuth({} as never);

    expect(mocks.betterAuth).toHaveBeenCalledOnce();
    expect(mocks.betterAuth).toHaveBeenCalledWith(
      expect.objectContaining({
        baseURL: "https://famplan.example.com",
        trustedOrigins: ["https://famplan.example.com", "https://admin.example.com"],
        advanced: expect.objectContaining({
          useSecureCookies: true,
          disableCSRFCheck: false,
          disableOriginCheck: false,
          defaultCookieAttributes: expect.objectContaining({
            httpOnly: true,
            sameSite: "lax",
            secure: true,
          }),
        }),
        emailAndPassword: expect.objectContaining({
          disableSignUp: true,
          minPasswordLength: 12,
          maxPasswordLength: 128,
        }),
        rateLimit: expect.objectContaining({
          enabled: true,
          storage: "database",
          customRules: expect.objectContaining({
            "/oauth2/authorize": { window: 60, max: 30 },
          }),
        }),
      }),
    );
  });

  it("preserves CIMD caches within a binding and rebuilds on auth configuration changes", () => {
    setEnvironment({
      BETTER_AUTH_SECRET: "x".repeat(32),
      BETTER_AUTH_URL: "https://famplan.example.com",
    });
    Object.assign(testEnv, { DB: {} });
    const first = createAuth({} as never);
    expect(createAuth({} as never)).toBe(first);
    setEnvironment({ BETTER_AUTH_URL: "https://new.famplan.example.com" });
    expect(createAuth({} as never)).not.toBe(first);
    setEnvironment({ AUTH_OAUTH_AUTHORIZATION_RATE_LIMIT_MAX: "100" });
    createAuth({} as never);
    expect(mocks.betterAuth).toHaveBeenCalledTimes(3);
    expect(mocks.betterAuth).toHaveBeenLastCalledWith(
      expect.objectContaining({
        rateLimit: expect.objectContaining({
          customRules: expect.objectContaining({
            "/oauth2/authorize": { window: 60, max: 100 },
          }),
        }),
      }),
    );
  });

  it.each([
    { activeUsers: [], allowed: false },
    { activeUsers: [{ id: "user-1" }], allowed: true },
  ])("allows session creation only for active users", async ({ activeUsers, allowed }) => {
    setEnvironment({
      BETTER_AUTH_SECRET: "x".repeat(32),
      BETTER_AUTH_URL: "https://famplan.example.com",
    });
    const db = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue(activeUsers) })),
        })),
      })),
    };

    createAuth(db as never);
    const options = mocks.betterAuth.mock.calls[0]?.[0] as {
      databaseHooks: { session: { create: { before: (session: unknown) => Promise<boolean> } } };
    };
    await expect(options.databaseHooks.session.create.before({ userId: "user-1" })).resolves.toBe(
      allowed,
    );
  });
});
