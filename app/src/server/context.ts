import { getRequest } from "@tanstack/react-start/server";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { createAuth, type AppAuth } from "./auth";
import { authenticateApiKey, API_KEY_PREFIX } from "./api-keys";
import { ensureDevelopmentSeed, getDb, type AppDatabase } from "./db/client";
import { householdMembers, households, session, user } from "./db/schema";

export const HOUSEHOLD_SELECTION_COOKIE = "famplan_household";
const HOUSEHOLD_SELECTION_HEADER = "x-famplan-household-id";

export type HouseholdMembership = {
  memberId: number;
  householdId: number;
  userId: string;
  username: string;
  displayName: string;
  role: string;
  householdName: string;
  householdTimezone: string;
};

export type AppIdentity = HouseholdMembership & {
  memberships: HouseholdMembership[];
  credential: {
    kind: "api_key" | "session";
    id: string;
  };
};

export type AppContext = {
  db: AppDatabase;
  auth: AppAuth;
  identity: AppIdentity;
};

export class AppError extends Error {
  constructor(
    public readonly code: "UNAUTHORIZED" | "FORBIDDEN" | "BAD_REQUEST" | "NOT_FOUND" | "CONFLICT",
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

function cookieValue(request: Request, name: string) {
  const cookies = request.headers.get("cookie");
  if (!cookies) {
    return undefined;
  }

  for (const item of cookies.split(";")) {
    const separator = item.indexOf("=");
    if (separator < 0 || item.slice(0, separator).trim() !== name) {
      continue;
    }
    const value = item.slice(separator + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return undefined;
}

function householdIdFromValue(value: string | undefined) {
  if (!value || !/^\d+$/.test(value)) {
    return undefined;
  }
  const householdId = Number(value);
  return Number.isSafeInteger(householdId) && householdId > 0 ? householdId : undefined;
}

export function bearerToken(request: Request) {
  const authorization = request.headers.get("authorization");
  if (authorization === null) {
    return undefined;
  }
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization.trim());
  if (!match?.[1]) {
    throw new AppError("UNAUTHORIZED", "unauthorized");
  }
  return match[1];
}

async function authenticateBearerSession(db: AppDatabase, token: string) {
  const authenticated = await db
    .select({ id: session.id, userId: session.userId })
    .from(session)
    .innerJoin(user, eq(user.id, session.userId))
    .where(
      and(eq(session.token, token), gt(session.expiresAt, new Date()), isNull(user.disabledAt)),
    )
    .limit(1);
  return authenticated[0];
}

async function authenticatedUser(
  db: AppDatabase,
  auth: AppAuth,
  request: Request,
): Promise<{
  userId: string;
  fixedHouseholdId?: number;
  credential: AppIdentity["credential"];
}> {
  const token = bearerToken(request);
  if (token !== undefined) {
    if (token.startsWith(API_KEY_PREFIX)) {
      const apiKey = await authenticateApiKey(db, token);
      if (!apiKey) {
        throw new AppError("UNAUTHORIZED", "unauthorized");
      }
      return {
        userId: apiKey.userId,
        fixedHouseholdId: apiKey.householdId,
        credential: { kind: "api_key" as const, id: apiKey.apiKeyId },
      };
    }

    const authenticatedSession = await authenticateBearerSession(db, token);
    if (!authenticatedSession) {
      throw new AppError("UNAUTHORIZED", "unauthorized");
    }
    return {
      userId: authenticatedSession.userId,
      credential: { kind: "session" as const, id: authenticatedSession.id },
    };
  }

  const authSession = await auth.api.getSession({ headers: request.headers });
  if (!authSession?.user?.id) {
    throw new AppError("UNAUTHORIZED", "unauthorized");
  }

  const activeUser = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.id, authSession.user.id), isNull(user.disabledAt)))
    .limit(1);
  if (!activeUser[0]) {
    throw new AppError("UNAUTHORIZED", "unauthorized");
  }
  return {
    userId: authSession.user.id,
    credential: { kind: "session" as const, id: authSession.session.id },
  };
}

async function membershipsForUser(db: AppDatabase, userId: string) {
  return db
    .select({
      memberId: householdMembers.id,
      householdId: householdMembers.householdId,
      userId: user.id,
      username: user.username,
      displayName: user.name,
      role: householdMembers.role,
      householdName: households.name,
      householdTimezone: households.timezone,
    })
    .from(householdMembers)
    .innerJoin(households, eq(households.id, householdMembers.householdId))
    .innerJoin(user, eq(user.id, householdMembers.userId))
    .where(and(eq(householdMembers.userId, userId), eq(user.id, userId)))
    .orderBy(asc(householdMembers.householdId), asc(householdMembers.id));
}

export function selectedMembership(
  memberships: HouseholdMembership[],
  request: Request,
  fixedHouseholdId?: number,
) {
  if (fixedHouseholdId !== undefined) {
    const membership = memberships.find((item) => item.householdId === fixedHouseholdId);
    if (!membership) {
      throw new AppError("FORBIDDEN", "household access denied");
    }

    const requestedHeader = request.headers.get(HOUSEHOLD_SELECTION_HEADER);
    const requestedHeaderId = householdIdFromValue(requestedHeader ?? undefined);
    if (requestedHeader !== null && requestedHeaderId !== fixedHouseholdId) {
      throw new AppError("FORBIDDEN", "household access denied");
    }
    return membership;
  }

  const requestedHeader = request.headers.get(HOUSEHOLD_SELECTION_HEADER);
  if (requestedHeader !== null) {
    const requestedId = householdIdFromValue(requestedHeader);
    if (requestedId === undefined) {
      throw new AppError("BAD_REQUEST", "invalid household selection");
    }
    const membership = memberships.find((item) => item.householdId === requestedId);
    if (!membership) {
      throw new AppError("FORBIDDEN", "household access denied");
    }
    return membership;
  }

  const selectedCookie = householdIdFromValue(cookieValue(request, HOUSEHOLD_SELECTION_COOKIE));
  return (
    (selectedCookie === undefined
      ? undefined
      : memberships.find((item) => item.householdId === selectedCookie)) ?? memberships[0]
  );
}

export async function getAppContext(request?: Request): Promise<AppContext> {
  const db = getDb();
  await ensureDevelopmentSeed(db);
  const auth = createAuth(db);
  const currentRequest = request ?? getRequest();
  const principal = await authenticatedUser(db, auth, currentRequest);
  const memberships = await membershipsForUser(db, principal.userId);

  if (memberships.length === 0) {
    throw new AppError("FORBIDDEN", "user has no household membership");
  }

  const membership = selectedMembership(memberships, currentRequest, principal.fixedHouseholdId);
  if (!membership) {
    throw new AppError("FORBIDDEN", "user has no household membership");
  }

  return {
    db,
    auth,
    identity: {
      ...membership,
      memberships,
      credential: principal.credential,
    },
  };
}

export function publicMe(identity: AppIdentity) {
  return {
    user: {
      id: identity.userId,
      username: identity.username,
      display_name: identity.displayName,
    },
    household: {
      id: identity.householdId,
      name: identity.householdName,
      timezone: identity.householdTimezone,
      member_id: identity.memberId,
      role: identity.role,
    },
    membership: {
      id: identity.memberId,
      role: identity.role,
    },
    households: identity.memberships.map((membership) => ({
      id: membership.householdId,
      name: membership.householdName,
      timezone: membership.householdTimezone,
      member_id: membership.memberId,
      role: membership.role,
    })),
  };
}

export function publicError(error: unknown) {
  if (error instanceof AppError) {
    return {
      status:
        error.code === "UNAUTHORIZED"
          ? 401
          : error.code === "FORBIDDEN"
            ? 403
            : error.code === "NOT_FOUND"
              ? 404
              : error.code === "CONFLICT"
                ? 409
                : 400,
      error: error.message,
      code: error.code,
    };
  }
  return { status: 500, error: "internal server error", code: "INTERNAL" as const };
}
