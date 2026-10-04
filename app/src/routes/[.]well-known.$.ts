import { createFileRoute } from "@tanstack/react-router";
import { createAuth } from "../server/auth";
import { getDb } from "../server/db/client";

const metadata = ({ request }: { request: Request }) => createAuth(getDb()).handler(request);

export const Route = createFileRoute("/.well-known/$")({
  server: { handlers: { GET: metadata, HEAD: metadata } },
});
