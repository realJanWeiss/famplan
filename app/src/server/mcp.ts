import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { registerAuthTools } from "./mcp/auth";
import { registerProductTools } from "./mcp/products";
import { registerRecipeTools } from "./mcp/recipes";
import { registerMealPlanTools } from "./mcp/meal-plan";
import { registerInventoryTools } from "./mcp/inventory";
import { registerShoppingTools } from "./mcp/shopping";
import { registerTodoTools } from "./mcp/todos";
import { publicError, type SessionContext } from "./context";
import { consumeMcpRateLimit, MCP_MAX_PAYLOAD_BYTES, type McpRateLimit } from "./mcp/limits";

import { getMcpContext } from "./mcp/oauth";

type ParsedMcpRequest = {
  request: Request;
  parsedBody?: unknown;
  operation: string;
  feature: string;
};

function jsonRpcError(status: number, code: number, message: string, data?: unknown) {
  return Response.json(
    {
      jsonrpc: "2.0",
      error: { code, message, ...(data === undefined ? {} : { data }) },
      id: null,
    },
    { status },
  );
}

function requestID(request: Request) {
  const supplied = request.headers.get("x-request-id") ?? request.headers.get("cf-ray");
  return supplied && /^[A-Za-z0-9._:-]{1,128}$/.test(supplied) ? supplied : crypto.randomUUID();
}

function operationDetails(body: unknown) {
  if (Array.isArray(body)) return { operation: "batch", feature: "mcp" };
  if (!body || typeof body !== "object") return { operation: "unknown", feature: "mcp" };
  const message = body as { method?: unknown; params?: unknown };
  const operation = typeof message.method === "string" ? message.method : "unknown";
  if (operation !== "tools/call" || !message.params || typeof message.params !== "object") {
    return { operation, feature: "mcp" };
  }
  const name = (message.params as { name?: unknown }).name;
  if (typeof name !== "string") return { operation, feature: "mcp" };
  if (/todo|recurrence/.test(name)) return { operation: name, feature: "todos" };
  if (/shopping/.test(name)) return { operation: name, feature: "shopping" };
  if (/inventory/.test(name)) return { operation: name, feature: "inventory" };
  if (/meal_plan/.test(name)) return { operation: name, feature: "meal_plan" };
  if (/recipe|review/.test(name)) return { operation: name, feature: "recipes" };
  if (/product|unit/.test(name)) return { operation: name, feature: "products" };
  return { operation: name, feature: "auth" };
}

async function readPostBody(request: Request): Promise<unknown> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > MCP_MAX_PAYLOAD_BYTES) {
    throw new RangeError("payload too large");
  }
  if (!request.body) return undefined;

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MCP_MAX_PAYLOAD_BYTES) {
      await reader.cancel();
      throw new RangeError("payload too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function parseMcpRequest(request: Request): Promise<ParsedMcpRequest | Response> {
  if (request.method !== "POST") {
    return { request, operation: request.method.toLowerCase(), feature: "mcp" };
  }
  try {
    const parsedBody = await readPostBody(request);
    return { request, parsedBody, ...operationDetails(parsedBody) };
  } catch (error) {
    if (error instanceof RangeError) {
      return jsonRpcError(413, -32000, "Payload too large");
    }
    return jsonRpcError(400, -32700, "Parse error: Invalid JSON");
  }
}

function withResponseHeaders(response: Response, id: string, rate?: McpRateLimit) {
  const headers = new Headers(response.headers);
  headers.set("x-request-id", id);
  if (rate) {
    headers.set("x-ratelimit-limit", String(rate.limit));
    headers.set("x-ratelimit-remaining", String(rate.remaining));
    headers.set("x-ratelimit-reset", String(Math.ceil(rate.resetAt / 1000)));
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function responseHasToolError(response: Response) {
  if (!response.headers.get("content-type")?.includes("application/json")) return false;
  try {
    const body = (await response.clone().json()) as { result?: { isError?: boolean } };
    return body.result?.isError === true;
  } catch {
    return false;
  }
}

function logMcpRequest(input: {
  requestId: string;
  operationId: string;
  operation: string;
  feature: string;
  status: number;
  outcome: "success" | "error";
  durationMs: number;
}) {
  console.log(JSON.stringify({ event: "mcp_request", ...input }));
}

function createServer(ctx: SessionContext) {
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
  const startedAt = Date.now();
  const currentRequestID = requestID(request);
  const operationId = crypto.randomUUID();
  const parsed = await parseMcpRequest(request);
  if (parsed instanceof Response) {
    const response = withResponseHeaders(parsed, currentRequestID);
    logMcpRequest({
      requestId: currentRequestID,
      operationId,
      operation: "parse",
      feature: "mcp",
      status: response.status,
      outcome: "error",
      durationMs: Date.now() - startedAt,
    });
    return response;
  }

  let ctx: SessionContext;
  try {
    const authenticated = await getMcpContext(parsed.request);
    if (authenticated instanceof Response) {
      const response = withResponseHeaders(authenticated, currentRequestID);
      logMcpRequest({
        requestId: currentRequestID,
        operationId,
        operation: parsed.operation,
        feature: parsed.feature,
        status: response.status,
        outcome: "error",
        durationMs: Date.now() - startedAt,
      });
      return response;
    }
    ctx = authenticated;
  } catch (error) {
    const publicResponse = publicError(error);
    const response = withResponseHeaders(
      jsonRpcError(publicResponse.status, -32001, publicResponse.error, {
        code: publicResponse.code,
      }),
      currentRequestID,
    );
    logMcpRequest({
      requestId: currentRequestID,
      operationId,
      operation: parsed.operation,
      feature: parsed.feature,
      status: response.status,
      outcome: "error",
      durationMs: Date.now() - startedAt,
    });
    return response;
  }

  let rate: McpRateLimit | undefined;
  let response: Response;
  try {
    rate = await consumeMcpRateLimit(ctx);
    if (!rate.allowed) {
      response = jsonRpcError(429, -32000, "Rate limit exceeded");
      response.headers.set("retry-after", String(rate.retryAfter));
    } else {
      const server = createServer(ctx);
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      await server.connect(transport);
      response = await transport.handleRequest(parsed.request, { parsedBody: parsed.parsedBody });
    }
  } catch {
    response = jsonRpcError(500, -32603, "Internal error");
  }

  const toolError = await responseHasToolError(response);
  response = withResponseHeaders(response, currentRequestID, rate);
  logMcpRequest({
    requestId: currentRequestID,
    operationId,
    operation: parsed.operation,
    feature: parsed.feature,
    status: response.status,
    outcome: response.status >= 400 || toolError ? "error" : "success",
    durationMs: Date.now() - startedAt,
  });
  return response;
}
