import { userCatalogs } from "../catalog-context";
import {
  createCatalog,
  addCatalogMember,
  attachCatalog,
  listCatalogMembers,
  removeCatalogMember,
} from "../../features/auth/catalog-service";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { addHouseholdMember, createHousehold } from "../../features/auth/service";
import { publicMe, selectHouseholdContext, type AppContext, type SessionContext } from "../context";
import { householdMembers, user } from "../db/schema";
import {
  additiveAnnotations,
  mutationAnnotations,
  readOnlyAnnotations,
  catalogIdInput,
  registerCatalogTool,
  householdIdInput,
  registerHouseholdTool,
  registerTool,
  toolResult,
} from "./shared";

const userID = z.string().trim().min(1).max(128);
const householdRole = z.enum(["admin", "member"]);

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

export function registerAuthTools(server: McpServer, ctx: SessionContext) {
  registerTool(
    server,
    "me",
    {
      annotations: readOnlyAnnotations,
      description:
        "Discover the authenticated user, accessible households and catalogs with permissions and household links in one call. Prefer this at the start of meal suggestions instead of separate households and catalogs calls. Optionally select a household to include its membership.",
      inputSchema: { household_id: householdIdInput.optional() },
    },
    async ({ household_id }) => {
      const identity =
        household_id === undefined
          ? ctx.identity
          : selectHouseholdContext(ctx, household_id).identity;
      const me = publicMe(identity);
      return toolResult({
        user: me.user,
        household: me.household
          ? {
              id: me.household.id,
              name: me.household.name,
              timezone: me.household.timezone,
            }
          : null,
        membership: me.membership,
        households: me.households,
        catalogs: await userCatalogs(ctx),
      });
    },
  );

  registerHouseholdTool(
    server,
    ctx,
    "household",
    {
      annotations: readOnlyAnnotations,
      description: "Return the authenticated household and its members.",
    },
    async (context) => toolResult(await householdResult(context)),
  );

  registerTool(
    server,
    "households",
    {
      annotations: readOnlyAnnotations,
      description: "List only the households the authenticated user can access.",
    },
    async () => toolResult({ households: publicMe(ctx.identity).households }),
  );

  registerTool(
    server,
    "create_household",
    {
      annotations: additiveAnnotations,
      description: "Create a household and make the authenticated user its owner.",
      inputSchema: {
        name: z.string().trim().min(1).max(100),
        timezone: z.string().trim().min(1).max(100),
        catalog_id: catalogIdInput.optional(),
      },
    },
    async ({ name, timezone, catalog_id }) =>
      toolResult(await createHousehold(ctx, { name, timezone, catalogId: catalog_id })),
  );

  registerHouseholdTool(
    server,
    ctx,
    "add_household_member",
    {
      annotations: mutationAnnotations,
      description: "Add an existing account to the selected household (administrator only).",
      inputSchema: { user_id: userID, role: householdRole.optional() },
    },
    async (context, { user_id, role }) =>
      toolResult(await addHouseholdMember(context, { userId: user_id, role })),
  );
  registerTool(
    server,
    "catalogs",
    {
      annotations: readOnlyAnnotations,
      description:
        "List accessible product and recipe catalogs, permissions, and attached household IDs.",
    },
    async () => toolResult({ catalogs: await userCatalogs(ctx) }),
  );
  registerTool(
    server,
    "create_catalog",
    {
      annotations: additiveAnnotations,
      description:
        "Create an independent product and recipe catalog owned by the authenticated user.",
      inputSchema: { name: z.string().trim().min(1).max(100) },
    },
    async (input) => toolResult(await createCatalog(ctx, input)),
  );
  registerCatalogTool(
    server,
    ctx,
    "catalog_members",
    {
      annotations: readOnlyAnnotations,
      description: "List the explicitly shared catalog's members.",
    },
    async (context) => toolResult(await listCatalogMembers(context)),
  );
  registerCatalogTool(
    server,
    ctx,
    "add_catalog_member",
    {
      annotations: mutationAnnotations,
      description:
        "Share a catalog with an existing account, or change their editor/viewer permission (catalog owner only).",
      inputSchema: { user_id: userID, role: z.enum(["editor", "viewer"]) },
    },
    async (context, { user_id, role }) =>
      toolResult(await addCatalogMember(context, { userId: user_id, role })),
  );
  registerTool(
    server,
    "attach_catalog",
    {
      annotations: mutationAnnotations,
      description:
        "Give a household read access to a catalog for stock and meal plans. Requires catalog ownership and household administrator permission.",
      inputSchema: { household_id: householdIdInput, catalog_id: catalogIdInput },
    },
    async ({ household_id, catalog_id }) =>
      toolResult(await attachCatalog(ctx, { householdId: household_id, catalogId: catalog_id })),
  );
  registerCatalogTool(
    server,
    ctx,
    "remove_catalog_member",
    {
      annotations: mutationAnnotations,
      description:
        "Remove direct catalog membership (owner only). Read access through linked households still applies.",
      inputSchema: { user_id: userID },
    },
    async (context, { user_id }) => toolResult(await removeCatalogMember(context, user_id)),
  );
}
