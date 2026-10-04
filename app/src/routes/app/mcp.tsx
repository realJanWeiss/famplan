import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { McpConnections } from "../../features/auth/mcp-connections";

export const Route = createFileRoute("/app/mcp")({
  component: function McpRoute() {
    return (
      <>
        <PageHeader
          eyebrow="Connections"
          title="MCP access"
          description="Connect an MCP client with OAuth and manage its access to your account."
        />
        <McpConnections />
      </>
    );
  },
});
