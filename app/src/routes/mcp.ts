import { createFileRoute } from "@tanstack/react-router";
import { handleMcp } from "../server/mcp";

const mcpHandler = ({ request }: { request: Request }) => handleMcp(request);

export const Route = createFileRoute("/mcp")({
  server: {
    handlers: {
      GET: mcpHandler,
      POST: mcpHandler,
      DELETE: mcpHandler,
    },
  },
});
