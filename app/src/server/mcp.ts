import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  createProduct,
  getProduct,
  listProducts,
  listUnits,
  archiveProduct,
  updateProduct,
} from "../features/products/service";
import {
  createRecipe,
  deleteRecipe,
  deleteRecipeReview,
  getRecipe,
  listRecipes,
  reviewRecipe,
  updateRecipe,
  type RecipeInput,
} from "../features/recipes/service";
import {
  addHouseholdMember,
  createApiKey,
  createHousehold,
  listApiKeys,
  provisionUser,
  revokeApiKey,
} from "../features/auth/service";
import { getAppContext, publicError, publicMe, type AppContext } from "./context";
import { householdMembers, user } from "./db/schema";

const productID = z.object({ product_id: z.number().int().positive() });

const recipeID = z.object({ recipe_id: z.number().int().positive() });

const ingredient = z.object({
  product_id: z.number().int().positive(),
  quantity_value: z.number().finite().nonnegative().nullable().optional(),
  unit_code: z.string().nullable().optional(),
  optional: z.boolean().default(false),
  note: z.string().nullable().optional(),
});

const recipeStep = z.object({ instruction: z.string() });

const recipeCreateInput = z.object({
  name: z.string(),
  description: z.string().nullable().optional(),
  servings: z.number().finite().positive(),
  ingredients: z.array(ingredient).default([]),
  steps: z.array(recipeStep).default([]),
});

const recipeUpdateInput = recipeID.extend({
  name: z.string().optional(),
  description: z.string().nullable().optional(),
  servings: z.number().finite().positive().optional(),
  ingredients: z.array(ingredient).nullable().optional(),
  steps: z.array(recipeStep).nullable().optional(),
});

const productUpdateInput = productID.extend({
  name: z.string().optional(),
  default_unit_code: z.string().nullable().optional(),
});

const reviewInput = recipeID.extend({
  rating: z.number().int().min(1).max(5),
  comment: z.string().nullable().optional(),
});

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

function toolResult(value: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
    structuredContent: value,
  };
}

function toolError(error: unknown) {
  const response = publicError(error);
  return {
    isError: true,
    content: [{ type: "text" as const, text: JSON.stringify({ error: response.error }) }],
  };
}

function registerTool(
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

function toRecipeInput(input: {
  name: string;
  description?: string | null;
  servings: number;
  ingredients: Array<z.infer<typeof ingredient>>;
  steps: Array<z.infer<typeof recipeStep>>;
}): RecipeInput {
  return {
    name: input.name,
    description: input.description ?? null,
    servings: input.servings,
    ingredients: input.ingredients.map((item) => ({
      product_id: item.product_id,
      quantity_value: item.quantity_value ?? null,
      unit_code: item.unit_code ?? null,
      optional: item.optional,
      note: item.note ?? null,
    })),
    steps: input.steps.map((step) => ({ instruction: step.instruction })),
  };
}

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

function registerTools(server: McpServer, ctx: AppContext) {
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

  registerTool(
    server,
    "list_units",
    { description: "List the units available for products and recipes." },
    async () => toolResult(await listUnits(ctx)),
  );

  registerTool(
    server,
    "list_products",
    {
      description: "List products in the authenticated household.",
      inputSchema: { include_archived: z.boolean().default(false) },
    },
    async ({ include_archived }) => toolResult(await listProducts(ctx, include_archived)),
  );

  registerTool(
    server,
    "get_product",
    {
      description: "Get one product from the authenticated household by ID.",
      inputSchema: productID,
    },
    async ({ product_id }) => toolResult(await getProduct(ctx, product_id)),
  );

  registerTool(
    server,
    "create_product",
    {
      description: "Create a household product with an optional default unit.",
      inputSchema: {
        name: z.string(),
        default_unit_code: z.string().nullable().optional(),
      },
    },
    async ({ name, default_unit_code }) =>
      toolResult(await createProduct(ctx, { name, default_unit_code: default_unit_code ?? null })),
  );

  registerTool(
    server,
    "update_product",
    {
      description: "Update a household product's name or default unit.",
      inputSchema: productUpdateInput,
    },
    async (input) => {
      const current = await getProduct(ctx, input.product_id);
      return toolResult(
        await updateProduct(ctx, current.id, {
          name: input.name ?? current.name,
          default_unit_code:
            input.default_unit_code === undefined
              ? current.default_unit_code
              : input.default_unit_code,
        }),
      );
    },
  );

  registerTool(
    server,
    "archive_product",
    {
      description: "Archive a household product.",
      inputSchema: productID,
    },
    async ({ product_id }) => toolResult(await archiveProduct(ctx, product_id)),
  );

  registerTool(
    server,
    "list_recipes",
    { description: "List recipes in the authenticated household." },
    async () => toolResult(await listRecipes(ctx)),
  );

  registerTool(
    server,
    "get_recipe",
    {
      description: "Get a recipe, its ingredients, steps, and reviews.",
      inputSchema: recipeID,
    },
    async ({ recipe_id }) => toolResult(await getRecipe(ctx, recipe_id)),
  );

  registerTool(
    server,
    "create_recipe",
    {
      description: "Create a household recipe with ordered ingredients and steps.",
      inputSchema: recipeCreateInput,
    },
    async (input) => toolResult(await createRecipe(ctx, toRecipeInput(input))),
  );

  registerTool(
    server,
    "update_recipe",
    {
      description: "Update supplied fields of a household recipe.",
      inputSchema: recipeUpdateInput,
    },
    async (input) => {
      const current = await getRecipe(ctx, input.recipe_id);
      const fullInput: RecipeInput = {
        name: input.name ?? current.name,
        description: input.description === undefined ? current.description : input.description,
        servings: input.servings ?? current.servings,
        ingredients:
          input.ingredients === undefined
            ? current.ingredients.map((item) => ({
                product_id: item.product_id,
                quantity_value: item.quantity_value,
                unit_code: item.unit_code,
                optional: item.optional,
                note: item.note,
              }))
            : input.ingredients === null
              ? []
              : toRecipeInput({
                  name: current.name,
                  description: current.description,
                  servings: current.servings,
                  ingredients: input.ingredients,
                  steps: [],
                }).ingredients,
        steps:
          input.steps === undefined
            ? current.steps.map((step) => ({ instruction: step.instruction }))
            : (input.steps?.map((step: { instruction: string }) => ({
                instruction: step.instruction,
              })) ?? []),
      };
      return toolResult(await updateRecipe(ctx, current.id, fullInput));
    },
  );

  registerTool(
    server,
    "delete_recipe",
    {
      description: "Permanently delete a household recipe and its children.",
      inputSchema: recipeID,
    },
    async (input) => {
      const id = input.recipe_id;
      await deleteRecipe(ctx, id);
      return toolResult({ deleted: true, recipe_id: id });
    },
  );

  registerTool(
    server,
    "review_recipe",
    {
      description: "Add or update the authenticated member's 1-to-5 star review.",
      inputSchema: reviewInput,
    },
    async ({ recipe_id, rating, comment }) =>
      toolResult(await reviewRecipe(ctx, recipe_id, { rating, comment: comment ?? null })),
  );

  registerTool(
    server,
    "delete_recipe_review",
    {
      description: "Delete the authenticated member's review for a recipe.",
      inputSchema: recipeID,
    },
    async (input) => {
      const id = input.recipe_id;
      await deleteRecipeReview(ctx, id);
      return toolResult({ deleted: true, recipe_id: id });
    },
  );
}

function createServer(ctx: AppContext) {
  const server = new McpServer({ name: "famplan", version: "0.1.0" });
  registerTools(server, ctx);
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
