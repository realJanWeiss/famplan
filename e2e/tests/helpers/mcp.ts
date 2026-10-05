import { expect, type APIRequestContext } from "@playwright/test";

import { authorizeMcp } from "../../../app/scripts/mcp-oauth";

export const mcpHeaders = {
  Accept: "application/json, text/event-stream",
  "Content-Type": "application/json",
};

const tokens = new WeakMap<APIRequestContext, Map<string, string>>();

export async function oauthHeaders(
  request: APIRequestContext,
  extraHeaders: Record<string, string> = {},
) {
  if (extraHeaders.Authorization || extraHeaders.authorization) return extraHeaders;
  const cookies = (await request.storageState()).cookies;
  const cookie = cookies.find((item) => item.name.endsWith(".session_token"));
  if (!cookie) throw new Error("Sign in before obtaining an OAuth token");
  let cache = tokens.get(request);
  if (!cache) {
    cache = new Map();
    tokens.set(request, cache);
  }
  let token = cache.get(cookie.value);
  if (!token) {
    const origin = new URL((await request.get("/api/health")).url()).origin;
    const fetcher: typeof fetch = async (input, init) => {
      const response = await request.fetch(String(input), {
        method: init?.method,
        headers: Object.fromEntries(new Headers(init?.headers)),
        data: init?.body?.toString(),
        maxRedirects: 0,
      });
      return new Response(await response.body(), {
        status: response.status(),
        headers: response.headers(),
      });
    };
    const credentials = await authorizeMcp(
      origin,
      `${cookie.name}=${cookie.value}`,
      "Famplan acceptance client",
      fetcher,
    );
    token = credentials.accessToken;
    cache.set(cookie.value, token);
  }
  return { ...extraHeaders, Authorization: `Bearer ${token}` };
}

type ToolMessage = {
  error?: unknown;
  result?: {
    isError?: boolean;
    content?: Array<{ text?: string }>;
  };
};

const scopes = new WeakMap<
  APIRequestContext,
  Map<
    string,
    Record<
      string,
      Array<{ id: number; household_ids?: number[]; default_household_ids?: number[] }>
    >
  >
>();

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
    headers: { ...mcpHeaders, ...(await oauthHeaders(request, extraHeaders)) },
  });
  expect(response.status()).toBe(200);
}

export async function callTool(
  request: APIRequestContext,
  name: string,
  args: Record<string, unknown>,
  extraHeaders: Record<string, string> = {},
): Promise<ToolMessage> {
  const cookies = (await request.storageState()).cookies;
  const credential =
    extraHeaders.Authorization ??
    extraHeaders.authorization ??
    cookies.find((cookie) => cookie.name.endsWith(".session_token"))?.value ??
    "anonymous";
  let cache = scopes.get(request);
  if (!cache) {
    cache = new Map();
    scopes.set(request, cache);
  }
  const cached = cache.get(credential) ?? {};
  cache.set(credential, cached);
  const accountTools = new Set([
    "me",
    "households",
    "create_household",
    "list_units",
    "catalogs",
    "create_catalog",
  ]);
  const catalogTool =
    /^(?:list_products|get_product|create_product|create_products|update_product|archive_product|unarchive_product|delete_product|list_recipes|get_recipe|create_recipe|update_recipe|delete_recipe|review_recipe|delete_recipe_review|catalog_members|add_catalog_member|remove_catalog_member)$/.test(
      name,
    );
  const scope = catalogTool ? "catalog" : "household";
  const parameter = `${scope}_id`;
  if (!accountTools.has(name) && args[parameter] === undefined) {
    const available =
      cached[scope] ??
      toolData<
        Record<
          string,
          Array<{ id: number; household_ids?: number[]; default_household_ids?: number[] }>
        >
      >(await callTool(request, `${scope}s`, {}, extraHeaders))[`${scope}s`];
    cached[scope] = available;
    const householdCookie = cookies.find((cookie) => cookie.name === "famplan_household");
    const householdId = Number(householdCookie?.value);
    const selected =
      scope === "catalog"
        ? (available.find((item) => item.default_household_ids?.includes(householdId)) ??
          available.find((item) => item.household_ids?.includes(householdId)) ??
          available[0])
        : (available.find((item) => item.id === householdId) ?? available[0]);
    if (selected) args = { ...args, [parameter]: selected.id };
  }
  const response = await request.post("/mcp", {
    data: {
      jsonrpc: "2.0",
      id: Date.now(),
      method: "tools/call",
      params: { name, arguments: args },
    },
    headers: { ...mcpHeaders, ...(await oauthHeaders(request, extraHeaders)) },
  });
  expect(response.status()).toBe(200);
  const message = (await response.json()) as ToolMessage;
  expect(message.error).toBeUndefined();
  if (
    [
      "create_catalog",
      "create_household",
      "add_household_member",
      "add_catalog_member",
      "remove_catalog_member",
      "attach_catalog",
    ].includes(name)
  )
    cache.delete(credential);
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
