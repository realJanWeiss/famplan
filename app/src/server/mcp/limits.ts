import { sql } from "drizzle-orm";
import type { AuthContext } from "../context";
import { getEnv } from "../db/client";
import { rateLimit } from "../db/schema";

const DEFAULT_RATE_LIMIT = 60;
const DEFAULT_RATE_WINDOW_SECONDS = 60;
export const MCP_MAX_PAYLOAD_BYTES = 256 * 1024;

function positiveInteger(value: string | undefined, fallback: number) {
  if (!value || !/^\d+$/.test(value)) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export type McpRateLimit = {
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfter: number;
  allowed: boolean;
};

export async function consumeMcpRateLimit(
  ctx: AuthContext,
  now = Date.now(),
): Promise<McpRateLimit> {
  const appEnv = getEnv();
  const limit = positiveInteger(appEnv.MCP_RATE_LIMIT_MAX, DEFAULT_RATE_LIMIT);
  const windowSeconds = positiveInteger(
    appEnv.MCP_RATE_LIMIT_WINDOW_SECONDS,
    DEFAULT_RATE_WINDOW_SECONDS,
  );
  const windowMilliseconds = windowSeconds * 1000;
  const windowStart = now - windowMilliseconds;
  const key = `mcp:${ctx.identity.credential.kind}:${ctx.identity.credential.id}`;

  const rows = await ctx.db
    .insert(rateLimit)
    .values({ id: crypto.randomUUID(), key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`CASE WHEN ${rateLimit.lastRequest} <= ${windowStart} THEN 1 ELSE ${rateLimit.count} + 1 END`,
        lastRequest: sql`CASE WHEN ${rateLimit.lastRequest} <= ${windowStart} THEN ${now} ELSE ${rateLimit.lastRequest} END`,
      },
    })
    .returning({ count: rateLimit.count, windowStartedAt: rateLimit.lastRequest });
  const row = rows[0];
  if (!row) throw new Error("MCP rate limit could not be recorded");

  const resetAt = row.windowStartedAt + windowMilliseconds;
  return {
    limit,
    remaining: Math.max(0, limit - row.count),
    resetAt,
    retryAfter: Math.max(1, Math.ceil((resetAt - now) / 1000)),
    allowed: row.count <= limit,
  };
}
