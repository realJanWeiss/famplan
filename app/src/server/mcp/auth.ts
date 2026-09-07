import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  addHouseholdMember,
  createApiKey,
  createHousehold,
  listApiKeys,
  provisionUser,
  revokeApiKey,
} from "../../features/auth/service";
import { publicMe, type AppContext } from "../context";
import { householdMembers, user } from "../db/schema";
import { registerTool, toolResult } from "./shared";

const userID = z.string().trim().min(1).max(128);
const householdRole = z.enum(["admin", "member"]);
const provisionUserInput = z.object({
  username: z.string().trim().min(3).max(30),
  display_name: z.string().trim().min(1).max(100),
  password: z.string().min(12).max(128),
  role: householdRole.optional(),
});
const createApiKeyInput = z.object({
  name: z.string().trim().min(1).max(100),
  user_id: userID.optional(),
  expires_at: z.string().max(80).optional(),
});

async function householdResult(ctx: AppContext) {
  const members = await ctx.db
    .select({
      id: householdMembers.id,
      householdId: householdMembers.householdId,
      userId: user.id,
      username: user.username,
      displayName: user.name,
      role: householdMembers.role,
    })
    .from(householdMembers)
    .innerJoin(user, eq(user.id, householdMembers.userId))
    .where(eq(householdMembers.householdId, ctx.identity.householdId))
    .orderBy(asc(householdMembers.id));

  return {
    household: {
      id: ctx.identity.householdId,
      name: ctx.identity.householdName,
      timezone: ctx.identity.householdTimezone,
    },
    members: members.map((member) => ({
      id: member.id,
      household_id: member.householdId,
      user_id: member.userId,
      username: member.username,
      display_name: member.displayName,
      role: member.role,
    })),
  };
}

export function registerAuthTools(server: McpServer, ctx: AppContext) {
  registerTool(
    server,
    "me",
    { description: "Return the authenticated Famplan user and current household." },
    async () => {
      const me = publicMe(ctx.identity);
      return toolResult({
        user: me.user,
        household: {
          id: me.household.id,
          name: me.household.name,
          timezone: me.household.timezone,
        },
        membership: me.membership,
        households: me.households,
      });
    },
  );

  registerTool(
    server,
    "household",
    { description: "Return the authenticated household and its members." },
    async () => toolResult(await householdResult(ctx)),
  );

  registerTool(
    server,
    "households",
    { description: "List only the households the authenticated user can access." },
    async () => toolResult({ households: publicMe(ctx.identity).households }),
  );

  registerTool(
    server,
    "create_household",
    {
      description: "Create a household and make the authenticated administrator its owner.",
      inputSchema: {
        name: z.string().trim().min(1).max(100),
        timezone: z.string().trim().min(1).max(100),
      },
    },
    async ({ name, timezone }) => toolResult(await createHousehold(ctx, { name, timezone })),
  );

  registerTool(
    server,
    "provision_user",
    {
      description: "Provision a password account in the selected household (administrator only).",
      inputSchema: provisionUserInput,
    },
    async ({ username, display_name, password, role }) =>
      toolResult(await provisionUser(ctx, { username, displayName: display_name, password, role })),
  );

  registerTool(
    server,
    "add_household_member",
    {
      description: "Add an existing account to the selected household (administrator only).",
      inputSchema: { user_id: userID, role: householdRole.optional() },
    },
    async ({ user_id, role }) =>
      toolResult(await addHouseholdMember(ctx, { userId: user_id, role })),
  );

  registerTool(
    server,
    "create_api_key",
    {
      description:
        "Create a household-bound bearer API key. The secret is returned once and cannot be recovered.",
      inputSchema: createApiKeyInput,
    },
    async ({ name, user_id, expires_at }) =>
      toolResult(
        await createApiKey(ctx, {
          name,
          userId: user_id,
          expiresAt: expires_at ? new Date(expires_at) : undefined,
        }),
      ),
  );

  registerTool(
    server,
    "list_api_keys",
    { description: "List API-key metadata without exposing secrets or hashes." },
    async () => toolResult(await listApiKeys(ctx)),
  );

  registerTool(
    server,
    "revoke_api_key",
    {
      description: "Revoke a household API key (the owner or an administrator may revoke it).",
      inputSchema: { id: userID },
    },
    async ({ id }) => toolResult(await revokeApiKey(ctx, id)),
  );
}
