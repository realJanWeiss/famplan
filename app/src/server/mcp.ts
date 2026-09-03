import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { registerAuthTools } from "./mcp/auth";
import { registerProductTools } from "./mcp/products";
import { registerRecipeTools } from "./mcp/recipes";
import { registerMealPlanTools } from "./mcp/meal-plan";
import { registerInventoryTools } from "./mcp/inventory";
import { registerShoppingTools } from "./mcp/shopping";
import { registerTodoTools } from "./mcp/todos";
import { getAppContext, publicError, type AppContext } from "./context";

function createServer(ctx: AppContext) {
  const server = new McpServer({ name: "famplan", version: "0.1.0" });
  registerAuthTools(server, ctx);
  registerProductTools(server, ctx);
  registerRecipeTools(server, ctx);
  registerMealPlanTools(server, ctx);
  registerInventoryTools(server, ctx);
  registerShoppingTools(server, ctx);
  registerTodoTools(server, ctx);
  return server;
}

export async function handleMcp(request: Request) {
  let ctx: AppContext;
  try {
    ctx = await getAppContext(request);
  } catch (error) {
    const response = publicError(error);
    return Response.json(
      { error: response.error },
      {
        status: response.status,
        headers: response.status === 401 ? { "www-authenticate": "Bearer" } : undefined,
      },
    );
  }

  const server = createServer(ctx);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}
