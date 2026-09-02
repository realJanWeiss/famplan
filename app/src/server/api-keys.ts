import { and, eq, gt, isNull } from "drizzle-orm";
import type { AppDatabase } from "./db/client";
import { apiKeys, user } from "./db/schema";

export const API_KEY_PREFIX = "fp_";
const API_KEY_RANDOM_BYTES = 32;
const API_KEY_PREFIX_LENGTH = API_KEY_PREFIX.length + 12;

export type ApiKeyPrincipal = {
  apiKeyId: string;
  userId: string;
  householdId: number;
};

export type IssuedApiKey = {
  id: string;
  name: string;
  householdId: number;
  expiresAt: Date;
  secret: string;
};

function toBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function constantTimeEqual(left: string, right: string) {
  const leftBytes = new TextEncoder().encode(left);
  const rightBytes = new TextEncoder().encode(right);
  const length = Math.max(leftBytes.length, rightBytes.length);
  let difference = leftBytes.length ^ rightBytes.length;
  for (let index = 0; index < length; index += 1) {
    difference |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0);
  }
  return difference === 0;
}

async function hashApiKey(secret: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return toBase64Url(new Uint8Array(digest));
}

function newApiKeySecret() {
  const random = new Uint8Array(API_KEY_RANDOM_BYTES);
  crypto.getRandomValues(random);
  return `${API_KEY_PREFIX}${toBase64Url(random)}`;
}

function isApiKeySecret(value: string) {
  return /^fp_[A-Za-z0-9_-]{43}$/.test(value);
}

/**
 * Resolve a bearer API key without ever placing the secret in the request
 * context. API keys are household-bound, revocable, expiring credentials.
 */
export async function authenticateApiKey(
  db: AppDatabase,
  secret: string,
): Promise<ApiKeyPrincipal | null> {
  if (!isApiKeySecret(secret)) {
    return null;
  }

  const keyHash = await hashApiKey(secret);
  const candidates = await db
    .select({
      id: apiKeys.id,
      userId: apiKeys.userId,
      householdId: apiKeys.householdId,
      keyHash: apiKeys.keyHash,
    })
    .from(apiKeys)
    .innerJoin(user, eq(user.id, apiKeys.userId))
    .where(
      and(
        eq(apiKeys.keyPrefix, secret.slice(0, API_KEY_PREFIX_LENGTH)),
        isNull(apiKeys.revokedAt),
        gt(apiKeys.expiresAt, new Date()),
        isNull(user.disabledAt),
      ),
    )
    .limit(1);
  const candidate = candidates[0];
  if (!candidate || !constantTimeEqual(candidate.keyHash, keyHash)) {
    return null;
  }

  await db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, candidate.id));

  return {
    apiKeyId: candidate.id,
    userId: candidate.userId,
    householdId: candidate.householdId,
  };
}

export async function issueApiKey(
  db: AppDatabase,
  input: { userId: string; householdId: number; name: string; expiresAt: Date },
): Promise<IssuedApiKey> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const secret = newApiKeySecret();
    const now = new Date();
    const id = crypto.randomUUID();
    try {
      await db.insert(apiKeys).values({
        id,
        userId: input.userId,
        householdId: input.householdId,
        name: input.name,
        keyPrefix: secret.slice(0, API_KEY_PREFIX_LENGTH),
        keyHash: await hashApiKey(secret),
        expiresAt: input.expiresAt,
        createdAt: now,
      });
      return {
        id,
        name: input.name,
        householdId: input.householdId,
        expiresAt: input.expiresAt,
        secret,
      };
    } catch (error) {
      if (attempt === 2) {
        throw error;
      }
    }
  }

  throw new Error("could not issue API key");
}
