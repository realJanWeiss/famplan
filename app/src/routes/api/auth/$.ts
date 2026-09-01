import { createFileRoute } from "@tanstack/react-router";
import { createAuth } from "../../../server/auth";
import { ensureDevelopmentSeed, getDb } from "../../../server/db/client";

async function handleAuth({ request }: { request: Request }) {
  const db = getDb();
  await ensureDevelopmentSeed(db);
  return createAuth(db).handler(request);
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: handleAuth,
      POST: handleAuth,
    },
  },
});
