import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { AppError, getAuthContext } from "../../server/context";
import { oauthClient, oauthConsent, oauthRefreshToken, verification } from "../../server/db/schema";

export const getMcpConnections = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const ctx = await getAuthContext();
  const connections = await ctx.db
    .select({
      id: oauthConsent.id,
      name: oauthClient.name,
      clientId: oauthConsent.clientId,
      scopes: oauthConsent.scopes,
    })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(eq(oauthConsent.userId, ctx.identity.userId))
    .orderBy(asc(oauthConsent.createdAt));
  return {
    endpoint: `${ctx.auth.options.baseURL}/mcp`,
    connections: connections.map((connection) => ({
      ...connection,
      scopes: JSON.parse(connection.scopes) as string[],
    })),
  };
});

export const disconnectMcpClient = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(1).max(128) }))
  .handler(async ({ data }) => {
    const ctx = await getAuthContext();
    const [grant] = await ctx.db
      .select()
      .from(oauthConsent)
      .where(and(eq(oauthConsent.id, data.id), eq(oauthConsent.userId, ctx.identity.userId)))
      .limit(1);
    if (!grant) throw new AppError("NOT_FOUND", "Connection not found");
    await ctx.db.batch([
      // Better Auth stores pending codes as JSON in the shared verification
      // table. Invalidate them with the grant so reconnecting cannot revive
      // a code issued before Disconnect. Other verification values may not be JSON.
      ctx.db.delete(verification).where(sql`case when json_valid(${verification.value}) then
        json_extract(${verification.value}, '$.type') = 'authorization_code'
        and json_extract(${verification.value}, '$.userId') = ${ctx.identity.userId}
        and json_extract(${verification.value}, '$.query.client_id') = ${grant.clientId}
        else 0 end`),
      ctx.db
        .delete(oauthConsent)
        .where(
          and(
            eq(oauthConsent.clientId, grant.clientId),
            eq(oauthConsent.userId, ctx.identity.userId),
          ),
        ),
      ctx.db
        .update(oauthRefreshToken)
        .set({
          revoked: new Date(),
          rotatedAt: null,
          rotationReplayResponse: null,
          rotationReplayExpiresAt: null,
        })
        .where(
          and(
            eq(oauthRefreshToken.clientId, grant.clientId),
            eq(oauthRefreshToken.userId, ctx.identity.userId),
          ),
        ),
    ]);
    return { disconnected: true };
  });

export const getConsentClient = createServerFn({ method: "GET" })
  .validator(
    z.object({ clientId: z.string().min(1).max(2048), oauthQuery: z.string().min(1).max(16384) }),
  )
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const ctx = await getAuthContext();
    const client = await ctx.auth.api.getOAuthClientPublicPrelogin({
      headers: getRequest().headers,
      body: { client_id: data.clientId, oauth_query: data.oauthQuery },
    });
    const params = new URLSearchParams(data.oauthQuery);
    if (params.get("client_id") !== data.clientId)
      throw new AppError("BAD_REQUEST", "Invalid client request");
    return {
      name: client.client_name ?? "MCP client",
      clientId: data.clientId,
      scopes: (params.get("scope") ?? "").split(" "),
    };
  });
