import { AppError } from "./context";

export function requireSameOriginForCookieAuth(request: Request) {
  if (request.headers.has("authorization")) {
    return;
  }
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    throw new AppError("FORBIDDEN", "origin not allowed");
  }
}
