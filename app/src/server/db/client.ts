import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { env } from "cloudflare:workers";
import { schema } from "./schema";

export type AppDatabase = DrizzleD1Database<typeof schema>;

export type AppEnv = {
  DB: D1Database;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  BETTER_AUTH_TRUSTED_ORIGINS?: string;
  MCP_RATE_LIMIT_MAX?: string;
  MCP_RATE_LIMIT_WINDOW_SECONDS?: string;
  AUTH_SIGN_IN_RATE_LIMIT_MAX?: string;
  AUTH_OAUTH_AUTHORIZATION_RATE_LIMIT_MAX?: string;
  AUTH_OAUTH_REGISTRATION_RATE_LIMIT_MAX?: string;
  AUTH_OAUTH_TOKEN_RATE_LIMIT_MAX?: string;
};

export function getEnv(): AppEnv {
  return env as AppEnv;
}

export function getDb(): AppDatabase {
  const binding = getEnv().DB;
  if (!binding) {
    throw new Error("The DB D1 binding is not configured");
  }
  return drizzle(binding, { schema });
}
