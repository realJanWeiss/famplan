import { getRequest } from "@tanstack/react-start/server";
import { and, asc, eq } from "drizzle-orm";
import { createAuth, type AppAuth } from "./auth";
import { ensureDevelopmentSeed, getDb, type AppDatabase } from "./db/client";
import { householdMembers, households, user } from "./db/schema";

export type AppIdentity = {
  userId: string;
  username: string;
  displayName: string;
  memberId: number;
  householdId: number;
  role: string;
  householdName: string;
  householdTimezone: string;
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

export async function getAppContext(request?: Request): Promise<AppContext> {
  const db = getDb();
  await ensureDevelopmentSeed(db);
  const auth = createAuth(db);
  const currentRequest = request ?? getRequest();
  const session = await auth.api.getSession({ headers: currentRequest.headers });

  if (!session?.user?.id) {
    throw new AppError("UNAUTHORIZED", "unauthorized");
  }

  const memberships = await db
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
    .where(and(eq(householdMembers.userId, session.user.id), eq(user.id, session.user.id)))
    .orderBy(asc(householdMembers.householdId), asc(householdMembers.id));

  const membership = memberships[0];
  if (!membership) {
    throw new AppError("FORBIDDEN", "user has no household membership");
  }

  return {
    db,
    auth,
    identity: {
      userId: membership.userId,
      username: membership.username ?? session.user.email,
      displayName: membership.displayName,
      memberId: membership.memberId,
      householdId: membership.householdId,
      role: membership.role,
      householdName: membership.householdName,
      householdTimezone: membership.householdTimezone,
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
    };
  }
  return { status: 500, error: "internal server error" };
}
