import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { jwt, username } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "./oauth-network";
import { and, eq, isNull } from "drizzle-orm";
import { getEnv, type AppDatabase } from "./db/client";
import { oauthConsent, schema, user } from "./db/schema";

const localTrustedOrigins = ["http://localhost:*", "http://127.0.0.1:*", "http://[::1]:*"];
const localHostnames = new Set(["localhost", "127.0.0.1", "[::1]"]);

function positiveInteger(value: string | undefined, fallback: number) {
  if (!value || !/^\d+$/.test(value)) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function parseBaseURL(baseURL: string) {
  try {
    const url = new URL(baseURL);
    if (!url.hostname || url.username || url.password || url.search || url.hash) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

function isLocalBaseURL(baseURL: URL) {
  return baseURL.protocol === "http:" && localHostnames.has(baseURL.hostname);
}

function trustedOrigins(value: string | undefined, baseURL: URL, local: boolean) {
  const configured = value
    ?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const origins = configured?.map((origin) => {
    const parsed = parseBaseURL(origin);
    if (!parsed || parsed.pathname !== "/") {
      throw new Error("BETTER_AUTH_TRUSTED_ORIGINS must contain valid origins");
    }
    if (!local && parsed.protocol !== "https:") {
      throw new Error("BETTER_AUTH_TRUSTED_ORIGINS must use HTTPS outside local development");
    }
    return parsed.origin;
  });

  return local
    ? [...localTrustedOrigins, ...(origins ?? [])]
    : [baseURL.origin, ...(origins ?? [])];
}

function buildAuth(db: AppDatabase) {
  const appEnv = getEnv();
  const secret = appEnv.BETTER_AUTH_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error(
      "BETTER_AUTH_SECRET must be configured with at least 32 characters in .dev.vars or the deployed Worker environment.",
    );
  }

  const configuredBaseURL = appEnv.BETTER_AUTH_URL;
  if (!configuredBaseURL) {
    throw new Error(
      "BETTER_AUTH_URL is not configured. Set the public HTTPS URL in the Worker environment or the local URL in .dev.vars.",
    );
  }
  const baseURL = parseBaseURL(configuredBaseURL);
  if (!baseURL || baseURL.pathname !== "/") {
    throw new Error("BETTER_AUTH_URL must be an absolute origin without a path");
  }
  const local = isLocalBaseURL(baseURL);
  if (!local && baseURL.protocol !== "https:") {
    throw new Error("BETTER_AUTH_URL must use HTTPS outside local development");
  }

  return betterAuth({
    appName: "Famplan",
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema,
    }),
    secret,
    baseURL: baseURL.origin,
    disabledPaths: ["/token"],
    trustedOrigins: trustedOrigins(appEnv.BETTER_AUTH_TRUSTED_ORIGINS, baseURL, local),
    advanced: {
      useSecureCookies: !local,
      disableCSRFCheck: false,
      disableOriginCheck: false,
      ipAddress: {
        ipAddressHeaders: ["cf-connecting-ip"],
      },
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: !local,
        path: "/",
      },
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      autoSignIn: false,
      minPasswordLength: 12,
      maxPasswordLength: 128,
    },
    plugins: [
      username({ immutableUsername: true }),
      jwt({ jwks: { keyPairConfig: { alg: "ES256" } } }),
      mcp({
        loginPage: "/oauth/login",
        consentPage: "/oauth/consent",
        resource: `${baseURL.origin}/mcp`,
        scopes: ["mcp:tools", "offline_access"],
        grantTypes: ["authorization_code", "refresh_token"],
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        allowPublicClientPrelogin: true,
        accessTokenExpiresIn: 60 * 15,
        extensions: [
          {
            claims: {
              accessToken: async ({ user: principal, client }) => {
                if (!principal) return {};
                const [grant] = await db
                  .select({ id: oauthConsent.id })
                  .from(oauthConsent)
                  .where(
                    and(
                      eq(oauthConsent.userId, principal.id),
                      eq(oauthConsent.clientId, client.clientId),
                    ),
                  )
                  .limit(1);
                if (!grant) {
                  throw new APIError("BAD_REQUEST", {
                    error: "invalid_grant",
                    error_description: "OAuth consent no longer exists",
                  });
                }
                // Consent IDs survive refresh and change after Disconnect,
                // even when a client reconnects in the same clock tick.
                return { famplan_grant_id: grant.id };
              },
            },
          },
        ],
        // Registration is public, but clients and resource policy are server-owned.
        clientPrivileges: ({ action }) => action === "create",
        resourcePrivileges: () => false,
      }),
      cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
    ],
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/oauth2/authorize": {
          window: 60,
          max: positiveInteger(appEnv.AUTH_OAUTH_AUTHORIZATION_RATE_LIMIT_MAX, 30),
        },
        "/oauth2/token": {
          window: 60,
          max: positiveInteger(appEnv.AUTH_OAUTH_TOKEN_RATE_LIMIT_MAX, 20),
        },
        "/oauth2/register": {
          window: 60,
          max: positiveInteger(appEnv.AUTH_OAUTH_REGISTRATION_RATE_LIMIT_MAX, 6),
        },
        "/sign-in/username": {
          window: 60,
          max: positiveInteger(appEnv.AUTH_SIGN_IN_RATE_LIMIT_MAX, 5),
        },
      },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (newSession) => {
            const activeUser = await db
              .select({ id: user.id })
              .from(user)
              .where(and(eq(user.id, newSession.userId), isNull(user.disabledAt)))
              .limit(1);
            return activeUser.length > 0;
          },
        },
      },
    },
  });
}

const authInstances = new WeakMap<
  D1Database,
  { configuration: string; auth: ReturnType<typeof buildAuth> }
>();

export function createAuth(db: AppDatabase) {
  const appEnv = getEnv();
  const binding = appEnv.DB;
  // Reuse the provider within an isolate so CIMD caches/fetch budgets and auth
  // initialization survive requests. Never share it across bindings or config.
  if (!binding) return buildAuth(db);
  const configuration = JSON.stringify([
    appEnv.BETTER_AUTH_URL,
    appEnv.BETTER_AUTH_SECRET,
    appEnv.BETTER_AUTH_TRUSTED_ORIGINS,
    appEnv.AUTH_SIGN_IN_RATE_LIMIT_MAX,
    appEnv.AUTH_OAUTH_AUTHORIZATION_RATE_LIMIT_MAX,
    appEnv.AUTH_OAUTH_REGISTRATION_RATE_LIMIT_MAX,
    appEnv.AUTH_OAUTH_TOKEN_RATE_LIMIT_MAX,
  ]);
  const cached = authInstances.get(binding);
  if (cached?.configuration === configuration) return cached.auth;
  const auth = buildAuth(db);
  authInstances.set(binding, { configuration, auth });
  return auth;
}

export type AppAuth = ReturnType<typeof createAuth>;
