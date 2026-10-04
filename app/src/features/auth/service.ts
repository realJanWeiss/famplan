import { selectCatalogContext } from "../../server/catalog-context";
import { hashPassword } from "better-auth/crypto";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { AppError, type AppContext, type AuthContext } from "../../server/context";
import { issueApiKey } from "../../server/api-keys";
import {
  account,
  apiKeys,
  householdMembers,
  catalogs,
  catalogMembers,
  householdCatalogs,
  households,
  shoppingLists,
  user,
} from "../../server/db/schema";

export const HOUSEHOLD_ROLES = ["owner", "admin", "member"] as const;
export type HouseholdRole = (typeof HOUSEHOLD_ROLES)[number];

const MAX_DISPLAY_NAME_LENGTH = 100;
const MAX_HOUSEHOLD_NAME_LENGTH = 100;
const MAX_API_KEY_NAME_LENGTH = 100;
const DEFAULT_API_KEY_LIFETIME_MS = 365 * 24 * 60 * 60 * 1000;

function normalizeUsername(username: string) {
  return username.trim().toLowerCase();
}

function validateUsername(username: string) {
  const normalized = normalizeUsername(username);
  if (normalized.length < 3 || normalized.length > 30 || !/^[a-z0-9_.]+$/.test(normalized)) {
    throw new AppError("BAD_REQUEST", "invalid username");
  }
  return normalized;
}

function validateDisplayName(displayName: string) {
  const value = displayName.trim();
  if (value.length < 1 || value.length > MAX_DISPLAY_NAME_LENGTH) {
    throw new AppError("BAD_REQUEST", "invalid display name");
  }
  return value;
}

function validateRole(role: string): HouseholdRole {
  if (!HOUSEHOLD_ROLES.includes(role as HouseholdRole)) {
    throw new AppError("BAD_REQUEST", "invalid household role");
  }
  return role as HouseholdRole;
}

function isAdministrator(ctx: AppContext) {
  return ctx.identity.role === "owner" || ctx.identity.role === "admin";
}

function requireAdministrator(ctx: AppContext) {
  if (!isAdministrator(ctx)) {
    throw new AppError("FORBIDDEN", "administrator permission required");
  }
}

function validateTimezone(timezone: string) {
  const value = timezone.trim();
  if (value.length < 1 || value.length > 100) {
    throw new AppError("BAD_REQUEST", "invalid household timezone");
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
  } catch {
    throw new AppError("BAD_REQUEST", "invalid household timezone");
  }
  return value;
}

function validateApiKeyName(name: string) {
  const value = name.trim();
  if (value.length < 1 || value.length > MAX_API_KEY_NAME_LENGTH) {
    throw new AppError("BAD_REQUEST", "invalid API key name");
  }
  return value;
}

function validateExpiry(expiresAt: Date | undefined) {
  const now = Date.now();
  const expiry = expiresAt ?? new Date(now + DEFAULT_API_KEY_LIFETIME_MS);
  if (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= now) {
    throw new AppError("BAD_REQUEST", "API key expiry must be in the future");
  }
  return expiry;
}

export function publicProvisionedUser(input: {
  id: string;
  username: string;
  displayName: string;
}) {
  return {
    id: input.id,
    username: input.username,
    display_name: input.displayName,
  };
}

export async function provisionUser(
  ctx: AppContext,
  input: { username: string; displayName: string; password: string; role?: string },
) {
  requireAdministrator(ctx);
  const username = validateUsername(input.username);
  const displayName = validateDisplayName(input.displayName);
  if (input.password.length < 12 || input.password.length > 128) {
    throw new AppError("BAD_REQUEST", "password does not meet policy");
  }
  const role = validateRole(input.role ?? "member");
  if (role === "owner") {
    throw new AppError("BAD_REQUEST", "new users cannot be assigned owner role");
  }
  if (role === "admin" && ctx.identity.role !== "owner") {
    throw new AppError("FORBIDDEN", "only an owner can grant administrator permission");
  }

  const existing = await ctx.db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.username, username))
    .limit(1);
  if (existing[0]) {
    throw new AppError("CONFLICT", "username is already in use");
  }

  const id = crypto.randomUUID();
  const now = new Date();
  const passwordHash = await hashPassword(input.password);
  try {
    await ctx.db.batch([
      ctx.db.insert(user).values({
        id,
        name: displayName,
        email: `${username}@famplan.local`,
        emailVerified: true,
        username,
        displayUsername: displayName,
        createdAt: now,
        updatedAt: now,
      }),
      ctx.db.insert(account).values({
        id: crypto.randomUUID(),
        accountId: id,
        providerId: "credential",
        issuer: "local:credential",
        userId: id,
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      }),
      ctx.db.insert(householdMembers).values({
        householdId: ctx.identity.householdId,
        userId: id,
        role,
      }),
    ]);
  } catch {
    const conflictingUser = await ctx.db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.username, username))
      .limit(1);
    if (conflictingUser[0]) {
      throw new AppError("CONFLICT", "username is already in use");
    }
    throw new AppError("CONFLICT", "user could not be provisioned");
  }

  const member = await ctx.db
    .select({ id: householdMembers.id })
    .from(householdMembers)
    .where(
      and(
        eq(householdMembers.householdId, ctx.identity.householdId),
        eq(householdMembers.userId, id),
      ),
    )
    .limit(1);
  if (!member[0]) {
    throw new AppError("CONFLICT", "user could not be provisioned");
  }

  return {
    user: publicProvisionedUser({ id, username, displayName }),
    membership: {
      id: member[0].id,
      household_id: ctx.identity.householdId,
      role,
    },
  };
}

export async function createHousehold(
  ctx: AuthContext,
  input: { name: string; timezone: string; catalogId?: number },
) {
  const name = input.name.trim();
  if (name.length < 1 || name.length > MAX_HOUSEHOLD_NAME_LENGTH) {
    throw new AppError("BAD_REQUEST", "invalid household name");
  }
  const timezone = validateTimezone(input.timezone);
  const existing = await ctx.db
    .select({ id: households.id })
    .from(households)
    .where(eq(households.name, name))
    .limit(1);
  if (existing[0]) {
    throw new AppError("CONFLICT", "household name is already in use");
  }

  if (
    input.catalogId !== undefined &&
    (await selectCatalogContext(ctx, input.catalogId)).identity.catalogRole !== "owner"
  ) {
    throw new AppError("FORBIDDEN", "catalog owner permission required");
  }
  const now = new Date();
  const householdId = sql<number>`(select id from households where name = ${name})`;
  try {
    const [created] = await ctx.db.batch([
      ctx.db
        .insert(households)
        .values({ name, timezone, createdAt: now })
        .returning({ id: households.id }),
      ...(input.catalogId === undefined
        ? [
            ctx.db
              .insert(catalogs)
              .values({
                name: `${name} recipes and products`,
                createdByUserId: ctx.identity.userId,
                createdAt: now,
              }),
          ]
        : []),
      ctx.db
        .insert(householdCatalogs)
        .values({
          householdId,
          catalogId: input.catalogId ?? sql<number>`last_insert_rowid()`,
          accessRole: "editor",
          isDefault: true,
        }),
      ...(input.catalogId === undefined
        ? [
            ctx.db
              .insert(catalogMembers)
              .values({
                catalogId: sql<number>`(select catalog_id from household_catalogs where household_id = ${householdId} and is_default = 1)`,
                userId: ctx.identity.userId,
                role: "owner",
              }),
          ]
        : []),
      ctx.db.insert(householdMembers).values({
        householdId,
        userId: ctx.identity.userId,
        role: "owner",
      }),
      ctx.db.insert(shoppingLists).values({
        householdId,
        name: "Grocery",
        systemKey: "grocery",
        createdAt: now,
        updatedAt: now,
      }),
    ]);
    if (!created[0]) throw new AppError("CONFLICT", "household could not be created");
    return { id: created[0].id, name, timezone, role: "owner" };
  } catch {
    throw new AppError("CONFLICT", "household could not be created");
  }
}

export async function addHouseholdMember(
  ctx: AppContext,
  input: { userId: string; role?: string },
) {
  requireAdministrator(ctx);
  const role = validateRole(input.role ?? "member");
  if (role === "owner") {
    throw new AppError("BAD_REQUEST", "owner role cannot be assigned here");
  }
  if (role === "admin" && ctx.identity.role !== "owner") {
    throw new AppError("FORBIDDEN", "only an owner can grant administrator permission");
  }

  const targetUser = await ctx.db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.id, input.userId), isNull(user.disabledAt)))
    .limit(1);
  if (!targetUser[0]) {
    throw new AppError("NOT_FOUND", "user not found");
  }
  const existing = await ctx.db
    .select({ id: householdMembers.id })
    .from(householdMembers)
    .where(
      and(
        eq(householdMembers.householdId, ctx.identity.householdId),
        eq(householdMembers.userId, input.userId),
      ),
    )
    .limit(1);
  if (existing[0]) {
    throw new AppError("CONFLICT", "user is already a household member");
  }

  const inserted = await ctx.db
    .insert(householdMembers)
    .values({ householdId: ctx.identity.householdId, userId: input.userId, role })
    .returning({ id: householdMembers.id });
  const member = inserted[0];
  if (!member) {
    throw new AppError("CONFLICT", "household membership could not be created");
  }
  return { id: member.id, household_id: ctx.identity.householdId, user_id: input.userId, role };
}

export async function createApiKey(
  ctx: AuthContext,
  input: { name: string; userId?: string; expiresAt?: Date },
) {
  const userId = input.userId ?? ctx.identity.userId;
  if (userId !== ctx.identity.userId) {
    throw new AppError("FORBIDDEN", "API keys belong to the authenticated user");
  }
  const issued = await issueApiKey(ctx.db, {
    userId,
    name: validateApiKeyName(input.name),
    expiresAt: validateExpiry(input.expiresAt),
  });
  return {
    id: issued.id,
    name: issued.name,
    expires_at: issued.expiresAt.toISOString(),
    secret: issued.secret,
    warning: "Store this secret now. It cannot be shown again.",
  };
}

export async function listApiKeys(ctx: AuthContext) {
  const keys = await ctx.db
    .select({
      id: apiKeys.id,
      userId: apiKeys.userId,
      name: apiKeys.name,
      expiresAt: apiKeys.expiresAt,
      lastUsedAt: apiKeys.lastUsedAt,
      revokedAt: apiKeys.revokedAt,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.userId, ctx.identity.userId))
    .orderBy(asc(apiKeys.createdAt));
  return {
    api_keys: keys.map((key) => ({
      id: key.id,
      user_id: key.userId,
      name: key.name,
      expires_at: key.expiresAt.toISOString(),
      last_used_at: key.lastUsedAt?.toISOString() ?? null,
      revoked_at: key.revokedAt?.toISOString() ?? null,
      created_at: key.createdAt.toISOString(),
    })),
  };
}

export async function revokeApiKey(ctx: AuthContext, apiKeyId: string) {
  const key = await ctx.db
    .select({ id: apiKeys.id, userId: apiKeys.userId })
    .from(apiKeys)
    .where(and(eq(apiKeys.id, apiKeyId), eq(apiKeys.userId, ctx.identity.userId)))
    .limit(1);
  const existing = key[0];
  if (!existing) {
    throw new AppError("NOT_FOUND", "API key not found");
  }
  await ctx.db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, apiKeyId), isNull(apiKeys.revokedAt)));
  return { revoked: true, id: apiKeyId };
}
