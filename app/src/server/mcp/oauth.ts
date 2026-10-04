import { createResourceServerChallenge } from "@better-auth/oauth-provider";
import { APIError } from "better-auth/api";
import {
  createDpopReplayStore,
  createInsufficientScopeError,
  enforceDpopBinding,
  isDpopBindingError,
  parseAccessTokenAuthorization,
  verifyJwsAccessToken,
} from "better-auth/oauth2";
import { decodeProtectedHeader, errors } from "jose";
import { and, eq } from "drizzle-orm";
import { createAuth } from "../auth";
import { AppError, resolveAuthContext, userContextForPrincipal } from "../context";
import { getDb } from "../db/client";
import { oauthClient, oauthConsent } from "../db/schema";

export const MCP_SCOPE = "mcp:tools";

export async function getMcpContext(request: Request) {
  const db = getDb();
  const auth = createAuth(db);
  const { baseURL, internalAdapter } = await auth.$context;
  const resource = `${auth.options.baseURL}/mcp`;
  try {
    const authorization = parseAccessTokenAuthorization(request.headers.get("authorization"));
    if (!authorization || authorization.scheme === "Unknown")
      throw new APIError("UNAUTHORIZED", { message: "OAuth access token required" });
    try {
      decodeProtectedHeader(authorization.token);
    } catch {
      throw new APIError("UNAUTHORIZED", { message: "Invalid OAuth access token" });
    }
    // Use the provider's local JWKS: a Worker cannot reliably fetch itself on
    // workers.dev. Better Auth still owns signature/issuer/audience validation.
    const payload = await verifyJwsAccessToken(authorization.token, {
      jwksFetch: () => auth.api.getJwks(),
      jwksCacheKey: auth,
      verifyOptions: {
        issuer: baseURL,
        audience: resource,
        algorithms: ["ES256"],
        requiredClaims: ["exp", "iat", "sub", "client_id", "famplan_grant_id"],
      },
    });
    await enforceDpopBinding({
      payload,
      authorization,
      proofJwt: request.headers.get("dpop"),
      method: request.method,
      url: request.url,
      replayStore: createDpopReplayStore(internalAdapter),
    });
    if (typeof payload.scope !== "string" || !payload.scope.split(" ").includes(MCP_SCOPE)) {
      throw createInsufficientScopeError([MCP_SCOPE]);
    }
    if (typeof payload.sub !== "string" || typeof payload.client_id !== "string") {
      throw new APIError("UNAUTHORIZED", { message: "Invalid OAuth principal" });
    }
    const [grant] = await db
      .select({ id: oauthConsent.id, scopes: oauthConsent.scopes })
      .from(oauthConsent)
      .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
      .where(
        and(
          eq(oauthConsent.userId, payload.sub),
          eq(oauthConsent.clientId, payload.client_id),
          eq(oauthClient.disabled, false),
        ),
      )
      .limit(1);
    // Consent is checked on every request, so Disconnect also rejects existing
    // JWTs immediately. Grant IDs prevent reconnect from reviving old JWTs,
    // without relying on second-resolution issuance times. Disabling an
    // account is checked by resolveAuthContext.
    if (
      !grant ||
      !(JSON.parse(grant.scopes) as string[]).includes(MCP_SCOPE) ||
      payload.famplan_grant_id !== grant.id
    ) {
      throw new APIError("UNAUTHORIZED", { message: "OAuth access revoked" });
    }
    const context = await resolveAuthContext(db, auth, {
      userId: payload.sub,
      credential: { kind: "oauth", id: `${payload.sub}:${payload.client_id}` },
    });
    return await userContextForPrincipal(context);
  } catch (error) {
    let challengeError = error;
    if (isDpopBindingError(error)) {
      challengeError = new APIError("UNAUTHORIZED", {
        error: error.code,
        error_description: error.message,
      });
    } else if (error instanceof AppError && error.code === "UNAUTHORIZED") {
      challengeError = new APIError("UNAUTHORIZED", { message: "OAuth access revoked" });
    }
    if (
      error instanceof errors.JOSEError &&
      !(error instanceof errors.JWKSInvalid) &&
      !(error instanceof errors.JWKSMultipleMatchingKeys)
    ) {
      challengeError = new APIError("UNAUTHORIZED", { message: "Invalid OAuth access token" });
    }
    const challenge = createResourceServerChallenge(challengeError, resource, {
      challengeScopes: [MCP_SCOPE],
    });
    if (!challenge) throw error;
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32001, message: challenge.message }, id: null },
      {
        status: challenge.statusCode,
        headers: challenge.headers,
      },
    );
  }
}
