import { drizzle } from "drizzle-orm/d1";
import { env } from "cloudflare:workers";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { and, eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { account, householdMembers, households, schema, units, user } from "./schema";

export type AppDatabase = DrizzleD1Database<typeof schema>;

export type AppEnv = {
  DB: D1Database;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  SEED_DEMO_DATA?: string;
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

const seedUnits = [
  { code: "mg", name: "Milligram", symbol: "mg", dimension: "mass", baseMultiplier: 0.001 },
  { code: "g", name: "Gram", symbol: "g", dimension: "mass", baseMultiplier: 1 },
  { code: "kg", name: "Kilogram", symbol: "kg", dimension: "mass", baseMultiplier: 1000 },
  { code: "ml", name: "Milliliter", symbol: "ml", dimension: "volume", baseMultiplier: 1 },
  { code: "cl", name: "Centiliter", symbol: "cl", dimension: "volume", baseMultiplier: 10 },
  { code: "l", name: "Liter", symbol: "l", dimension: "volume", baseMultiplier: 1000 },
  { code: "tsp", name: "Teaspoon", symbol: "tsp", dimension: "volume", baseMultiplier: 5 },
  { code: "tbsp", name: "Tablespoon", symbol: "tbsp", dimension: "volume", baseMultiplier: 15 },
  { code: "piece", name: "Piece", symbol: "pc", dimension: "count", baseMultiplier: 1 },
  { code: "pcs", name: "Pieces", symbol: "pcs", dimension: "count", baseMultiplier: 1 },
  { code: "dozen", name: "Dozen", symbol: "dozen", dimension: "count", baseMultiplier: 12 },
] as const;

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

  await db
    .insert(units)
    .values([...seedUnits])
    .onConflictDoNothing();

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
      .values({ householdId: household[0].id, userId: userID, role: "member" })
      .onConflictDoNothing({ target: [householdMembers.householdId, householdMembers.userId] });
  }
}
