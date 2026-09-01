import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { username } from "better-auth/plugins";
import type { AppDatabase } from "./db/client";
import { getEnv } from "./db/client";
import { schema } from "./db/schema";

const localTrustedOrigins = ["http://localhost:*", "http://127.0.0.1:*", "http://[::1]:*"];

function usesLocalBaseURL(baseURL?: string) {
  if (!baseURL) {
    return true;
  }

  try {
    const url = new URL(baseURL);
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}

export function createAuth(db: AppDatabase) {
  const appEnv = getEnv();
  const secret = appEnv.BETTER_AUTH_SECRET;

  if (!secret) {
    throw new Error(
      "BETTER_AUTH_SECRET is not configured. Set it in .dev.vars for local development or in the deployed Worker environment.",
    );
  }

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema,
    }),
    secret,
    baseURL: appEnv.BETTER_AUTH_URL || {
      allowedHosts: ["localhost", "localhost:*", "127.0.0.1", "127.0.0.1:*", "::1", "[::1]:*"],
      protocol: "http",
    },
    trustedOrigins: usesLocalBaseURL(appEnv.BETTER_AUTH_URL) ? localTrustedOrigins : undefined,
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      autoSignIn: false,
    },
    plugins: [username()],
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
  });
}

export type AppAuth = ReturnType<typeof createAuth>;
