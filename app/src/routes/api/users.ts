import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { provisionUser } from "../../features/auth/service";
import { getAppContext, publicError } from "../../server/context";
import { requireSameOriginForCookieAuth } from "../../server/request-security";

const provisionUserInput = z.object({
  username: z.string().trim().min(3).max(30),
  display_name: z.string().trim().min(1).max(100),
  password: z.string().min(12).max(128),
  role: z.enum(["admin", "member"]).optional(),
});

function jsonError(error: unknown) {
  const response = publicError(error);
  return Response.json(
    { error: { code: response.code, message: response.error } },
    { status: response.status, headers: { "cache-control": "no-store" } },
  );
}

async function provision({ request }: { request: Request }) {
  try {
    requireSameOriginForCookieAuth(request);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      body = undefined;
    }
    const parsed = provisionUserInput.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { error: { code: "BAD_REQUEST", message: "invalid request body" } },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    const context = await getAppContext(request);
    const result = await provisionUser(context, {
      username: parsed.data.username,
      displayName: parsed.data.display_name,
      password: parsed.data.password,
      role: parsed.data.role,
    });
    return Response.json(result, {
      status: 201,
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return jsonError(error);
  }
}

export const Route = createFileRoute("/api/users")({
  server: {
    handlers: {
      POST: provision,
    },
  },
});
