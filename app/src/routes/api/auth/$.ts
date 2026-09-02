import { createFileRoute } from "@tanstack/react-router";
import { createAuth } from "../../../server/auth";
import { ensureDevelopmentSeed, getDb } from "../../../server/db/client";

function authPath(request: Request) {
  return new URL(request.url).pathname.replace(/\/+$/, "");
}

function emailPasswordDisabledResponse() {
  return Response.json(
    { error: "not found" },
    { status: 404, headers: { "cache-control": "no-store" } },
  );
}

async function removeSessionToken(response: Response) {
  if (response.status < 200 || response.status >= 300) {
    return response;
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return response;
  }

  const body = await response.clone().text();
  try {
    const parsed: unknown = JSON.parse(body);
    if (!parsed || typeof parsed !== "object" || !("token" in parsed)) {
      return response;
    }
    const safeBody = { ...(parsed as Record<string, unknown>) };
    delete safeBody.token;
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.set("cache-control", "no-store");
    return new Response(JSON.stringify(safeBody), {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch {
    return response;
  }
}

async function handleAuth({ request }: { request: Request }) {
  const db = getDb();
  await ensureDevelopmentSeed(db);
  const path = authPath(request);
  if (path.endsWith("/sign-in/email")) {
    return emailPasswordDisabledResponse();
  }
  const response = await createAuth(db).handler(request);
  if (path.endsWith("/sign-in/username")) {
    return removeSessionToken(response);
  }
  return response;
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: handleAuth,
      POST: handleAuth,
    },
  },
});
