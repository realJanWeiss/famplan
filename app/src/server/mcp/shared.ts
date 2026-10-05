import { selectCatalogContext, type CatalogContext } from "../catalog-context";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  selectHouseholdContext,
  type SessionContext,
  type AppContext,
  publicError,
} from "../context";

export const readOnlyAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} satisfies ToolAnnotations;

export const additiveAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} satisfies ToolAnnotations;

export const mutationAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
} satisfies ToolAnnotations;

type ToolConfig = {
  description: string;
  inputSchema?: z.ZodObject | z.ZodRawShape;
  annotations: ToolAnnotations;
};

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
  config: ToolConfig,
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

export const householdIdInput = z
  .number()
  .int()
  .positive()
  .describe("Household ID from the households tool. The authenticated user must be a member.");

export function registerHouseholdTool(
  server: McpServer,
  context: SessionContext,
  name: string,
  config: ToolConfig,
  handler: (context: AppContext, input: any) => Promise<any>,
) {
  const scope = { household_id: householdIdInput };
  const inputSchema =
    config.inputSchema instanceof z.ZodObject
      ? config.inputSchema.extend(scope)
      : z.object({ ...config.inputSchema, ...scope });
  registerTool(server, name, { ...config, inputSchema }, async ({ household_id, ...input }) => {
    const householdContext = selectHouseholdContext(context, household_id);
    return handler(householdContext, input);
  });
}

export const catalogIdInput = z
  .number()
  .int()
  .positive()
  .describe(
    "Catalog ID from the catalogs tool. Read access is required; changes require owner or editor permission.",
  );

export function registerCatalogTool(
  server: McpServer,
  context: SessionContext,
  name: string,
  config: ToolConfig,
  handler: (context: CatalogContext, input: any) => Promise<any>,
) {
  const scope = { catalog_id: catalogIdInput };
  const inputSchema =
    config.inputSchema instanceof z.ZodObject
      ? config.inputSchema.extend(scope)
      : z.object({ ...config.inputSchema, ...scope });
  registerTool(server, name, { ...config, inputSchema }, async ({ catalog_id, ...input }) => {
    return handler(await selectCatalogContext(context, catalog_id), input);
  });
}
