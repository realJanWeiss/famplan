import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { consumeMcpRateLimit } from "./limits";

const testEnv = env as Env & Record<string, string | undefined>;

function context(count: number, windowStartedAt: number) {
  let inserted: Record<string, unknown> | undefined;
  return {
    context: {
      db: {
        insert: vi.fn(() => ({
          values: vi.fn((values: Record<string, unknown>) => {
            inserted = values;
            return {
              onConflictDoUpdate: vi.fn(() => ({
                returning: vi.fn().mockResolvedValue([{ count, windowStartedAt }]),
              })),
            };
          }),
        })),
      },
      identity: { credential: { kind: "api_key", id: "key-1" } },
    } as unknown as Parameters<typeof consumeMcpRateLimit>[0],
    inserted: () => inserted,
  };
}

afterEach(() => {
  for (const key of Object.keys(testEnv)) {
    delete testEnv[key];
  }
});

describe("consumeMcpRateLimit", () => {
  it("denies requests beyond the configured credential-specific limit", async () => {
    testEnv.MCP_RATE_LIMIT_MAX = "2";
    testEnv.MCP_RATE_LIMIT_WINDOW_SECONDS = "60";
    const { context: appContext, inserted } = context(3, 100_000);

    await expect(consumeMcpRateLimit(appContext, 100_000)).resolves.toEqual({
      limit: 2,
      remaining: 0,
      resetAt: 160_000,
      retryAfter: 60,
      allowed: false,
    });
    expect(inserted()?.key).toBe("mcp:api_key:key-1");
  });

  it("uses safe defaults when rate-limit environment values are invalid", async () => {
    testEnv.MCP_RATE_LIMIT_MAX = "unlimited";
    testEnv.MCP_RATE_LIMIT_WINDOW_SECONDS = "0";
    const { context: appContext } = context(1, 100_000);

    await expect(consumeMcpRateLimit(appContext, 100_000)).resolves.toMatchObject({
      limit: 60,
      remaining: 59,
      resetAt: 160_000,
      allowed: true,
    });
  });
});
