import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { ApiKeysPanel } from "../../features/auth/api-keys";

export const Route = createFileRoute("/app/mcp")({
  component: function McpRoute() {
    return (
      <>
        <PageHeader
          eyebrow="Connections"
          title="MCP access"
          description="Create a secure token for connecting an MCP client to your Famplan household."
        />
        <ApiKeysPanel />
      </>
    );
  },
});
