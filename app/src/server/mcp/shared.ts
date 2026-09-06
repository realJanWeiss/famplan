import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { publicError } from "../context";

export function toolResult(value: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
    structuredContent: value,
  };
}

function toolError(error: unknown) {
  const response = publicError(error);
  const value = { error: { code: response.code, message: response.error } };
  return {
    isError: true,
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
    structuredContent: value,
  };
}

export function registerTool(
  server: McpServer,
  name: string,
  config: any,
  handler: (input: any) => Promise<any>,
) {
  server.registerTool(name, config, async (input: any) => {
    try {
      return await handler(input);
    } catch (error) {
      return toolError(error);
    }
  });
}
