import { expect, type APIRequestContext } from "@playwright/test";

export const mcpHeaders = {
  Accept: "application/json, text/event-stream",
  "Content-Type": "application/json",
};

type ToolMessage = {
  error?: unknown;
  result?: {
    isError?: boolean;
    content?: Array<{ text?: string }>;
  };
};

export async function initializeMCP(
  request: APIRequestContext,
  extraHeaders: Record<string, string> = {},
) {
  const response = await request.post("/mcp", {
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "famplan-e2e", version: "1.0" },
      },
    },
    headers: { ...mcpHeaders, ...extraHeaders },
  });
  expect(response.status()).toBe(200);
}

export async function callTool(
  request: APIRequestContext,
  name: string,
  args: Record<string, unknown>,
  extraHeaders: Record<string, string> = {},
): Promise<ToolMessage> {
  const response = await request.post("/mcp", {
    data: {
      jsonrpc: "2.0",
      id: Date.now(),
      method: "tools/call",
      params: { name, arguments: args },
    },
    headers: { ...mcpHeaders, ...extraHeaders },
  });
  expect(response.status()).toBe(200);
  const message = (await response.json()) as ToolMessage;
  expect(message.error).toBeUndefined();
  return message;
}

export function toolData<T>(message: ToolMessage): T {
  expect(message.result?.isError).not.toBe(true);
  const text = message.result?.content?.[0]?.text;
  if (typeof text !== "string") {
    throw new Error("MCP tool response did not contain JSON text");
  }
  return JSON.parse(text) as T;
}
