import { drizzle } from "drizzle-orm/d1";
import { env } from "cloudflare:workers";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { and, eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { account, householdMembers, households, schema, shoppingLists, user } from "./schema";

export type AppDatabase = DrizzleD1Database<typeof schema>;

export type AppEnv = {
  DB: D1Database;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  BETTER_AUTH_TRUSTED_ORIGINS?: string;
  SEED_DEMO_DATA?: string;
  MCP_RATE_LIMIT_MAX?: string;
  MCP_RATE_LIMIT_WINDOW_SECONDS?: string;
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

type DemoUser = {
  username: string;
  displayName: string;
  password: string;
};

const demoUsers: DemoUser[] = [
  { username: "jan", displayName: "Jan", password: "jan-password" },
  { username: "lena", displayName: "Lena", password: "lena-password" },
  { username: "mathilda", displayName: "Mathilda", password: "mathilda-password" },
];

// This is deliberately opt-in. Production deployments should provision real
// accounts through an administrative workflow and must not receive demo
// credentials merely because the database is empty.
export async function ensureDevelopmentSeed(db: AppDatabase) {
  if (getEnv().SEED_DEMO_DATA !== "true") {
    return;
  }

  const configuredURL = getEnv().BETTER_AUTH_URL;
  let localURL = false;
  try {
    const url = configuredURL ? new URL(configuredURL) : undefined;
    localURL =
      url?.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
      url.pathname === "/";
  } catch {
    localURL = false;
  }
  if (!localURL) {
    throw new Error("SEED_DEMO_DATA is only allowed with a local HTTP BETTER_AUTH_URL");
  }

  const now = new Date();
  await db
    .insert(households)
    .values({ name: "Famplan Family", timezone: "Europe/Vienna", createdAt: now })
    .onConflictDoNothing({ target: households.name });
  const household = await db
    .select({ id: households.id })
    .from(households)
    .where(eq(households.name, "Famplan Family"))
    .limit(1);
  if (!household[0]) {
    throw new Error("development household could not be created");
  }

  await db
    .insert(shoppingLists)
    .values({
      householdId: household[0].id,
      name: "Grocery",
      systemKey: "grocery",
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({ target: [shoppingLists.householdId, shoppingLists.systemKey] });

  for (const demoUser of demoUsers) {
    const existing = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.username, demoUser.username))
      .limit(1);
    let userID = existing[0]?.id;
    let passwordHash: string | undefined;
    if (!userID) {
      userID = crypto.randomUUID();
      passwordHash = await hashPassword(demoUser.password);
      await db
        .insert(user)
        .values({
          id: userID,
          name: demoUser.displayName,
          email: `${demoUser.username}@famplan.local`,
          emailVerified: true,
          username: demoUser.username,
          displayUsername: demoUser.displayName,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: user.username });

      const inserted = await db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.username, demoUser.username))
        .limit(1);
      userID = inserted[0]?.id;
      if (!userID) {
        throw new Error(`development user ${demoUser.username} could not be created`);
      }
    }

    const credentialAccount = await db
      .select({ id: account.id })
      .from(account)
      .where(and(eq(account.userId, userID), eq(account.providerId, "credential")))
      .limit(1);
    if (!credentialAccount[0]) {
      await db
        .insert(account)
        .values({
          id: crypto.randomUUID(),
          accountId: userID,
          providerId: "credential",
          issuer: "local:credential",
          userId: userID,
          password: passwordHash ?? (await hashPassword(demoUser.password)),
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing();
    }

    await db
      .insert(householdMembers)
      .values({
        householdId: household[0].id,
        userId: userID,
        role: demoUser.username === "jan" ? "owner" : "member",
      })
      .onConflictDoNothing({ target: [householdMembers.householdId, householdMembers.userId] });

    if (demoUser.username === "jan") {
      await db
        .update(householdMembers)
        .set({ role: "owner" })
        .where(
          and(
            eq(householdMembers.householdId, household[0].id),
            eq(householdMembers.userId, userID),
          ),
        );
    }
  }
}
