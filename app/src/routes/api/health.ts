import { createFileRoute } from "@tanstack/react-router";
import { sql } from "drizzle-orm";
import { getDb } from "../../server/db/client";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        try {
          await getDb().run(sql`SELECT 1`);
          return Response.json({ status: "ok" });
        } catch {
          return Response.json({ status: "unhealthy" }, { status: 503 });
        }
      },
    },
  },
});
