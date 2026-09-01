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
import { getAppContext, publicError, publicMe, type AppContext } from "./context";
import { householdMembers, user } from "./db/schema";

const productIDFields = z.object({
  product_id: z.number().int().positive().optional(),
  id: z.number().int().positive().optional(),
});

const productID = productIDFields.refine(
  (input) => input.product_id !== undefined || input.id !== undefined,
  {
    message: "product_id or id is required",
  },
);

const recipeIDFields = z.object({
  recipe_id: z.number().int().positive().optional(),
  id: z.number().int().positive().optional(),
});

const recipeID = recipeIDFields.refine(
  (input) => input.recipe_id !== undefined || input.id !== undefined,
  {
    message: "recipe_id or id is required",
  },
);

const ingredient = z.object({
  product_id: z.number().int().positive(),
  quantity_value: z.number().finite().nonnegative().nullable().optional(),
  quantity: z.number().finite().nonnegative().nullable().optional(),
  unit_code: z.string().nullable().optional(),
  unit: z.string().nullable().optional(),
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

const recipeUpdateInput = recipeIDFields
  .extend({
    name: z.string().optional(),
    description: z.string().nullable().optional(),
    servings: z.number().finite().positive().optional(),
    ingredients: z.array(ingredient).nullable().optional(),
    steps: z.array(recipeStep).nullable().optional(),
  })
  .refine((input) => input.recipe_id !== undefined || input.id !== undefined, {
    message: "recipe_id or id is required",
  });

const productUpdateInput = productIDFields
  .extend({
    name: z.string().optional(),
    default_unit_code: z.string().nullable().optional(),
  })
  .refine((input) => input.product_id !== undefined || input.id !== undefined, {
    message: "product_id or id is required",
  });

const reviewInput = recipeIDFields
  .extend({
    rating: z.number().int().min(1).max(5),
    comment: z.string().nullable().optional(),
  })
  .refine((input) => input.recipe_id !== undefined || input.id !== undefined, {
    message: "recipe_id or id is required",
  });

function selectedID(input: { product_id?: number; recipe_id?: number; id?: number }) {
  return input.product_id ?? input.recipe_id ?? input.id!;
}

function toolResult(value: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
    structuredContent: value,
  };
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
      quantity_value: item.quantity_value ?? item.quantity ?? null,
      unit_code: item.unit_code ?? item.unit ?? null,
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
  server.registerTool(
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
      });
    },
  );

  server.registerTool(
    "household",
    { description: "Return the authenticated household and its members." },
    async () => toolResult(await householdResult(ctx)),
  );

  server.registerTool(
    "list_units",
    { description: "List the units available for products and recipes." },
    async () => toolResult(await listUnits(ctx)),
  );

  server.registerTool(
    "list_products",
    {
      description: "List products in the authenticated household.",
      inputSchema: { include_archived: z.boolean().default(false) },
    },
    async ({ include_archived }) => toolResult(await listProducts(ctx, include_archived)),
  );

  server.registerTool(
    "get_product",
    {
      description: "Get one product from the authenticated household by ID.",
      inputSchema: productID,
    },
    async (input) => toolResult(await getProduct(ctx, selectedID(input))),
  );

  server.registerTool(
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

  server.registerTool(
    "update_product",
    {
      description: "Update a household product's name or default unit.",
      inputSchema: productUpdateInput,
    },
    async (input) => {
      const current = await getProduct(ctx, selectedID(input));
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

  server.registerTool(
    "archive_product",
    {
      description: "Archive a household product.",
      inputSchema: productID,
    },
    async (input) => toolResult(await archiveProduct(ctx, selectedID(input))),
  );

  server.registerTool(
    "list_recipes",
    { description: "List recipes in the authenticated household." },
    async () => toolResult(await listRecipes(ctx)),
  );

  server.registerTool(
    "get_recipe",
    {
      description: "Get a recipe, its ingredients, steps, and reviews.",
      inputSchema: recipeID,
    },
    async (input) => toolResult(await getRecipe(ctx, selectedID(input))),
  );

  server.registerTool(
    "create_recipe",
    {
      description: "Create a household recipe with ordered ingredients and steps.",
      inputSchema: recipeCreateInput,
    },
    async (input) => toolResult(await createRecipe(ctx, toRecipeInput(input))),
  );

  server.registerTool(
    "update_recipe",
    {
      description: "Update supplied fields of a household recipe.",
      inputSchema: recipeUpdateInput,
    },
    async (input) => {
      const current = await getRecipe(ctx, selectedID(input));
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
            : (input.steps?.map((step) => ({ instruction: step.instruction })) ?? []),
      };
      return toolResult(await updateRecipe(ctx, current.id, fullInput));
    },
  );

  server.registerTool(
    "delete_recipe",
    {
      description: "Permanently delete a household recipe and its children.",
      inputSchema: recipeID,
    },
    async (input) => {
      const id = selectedID(input);
      await deleteRecipe(ctx, id);
      return toolResult({ deleted: true, recipe_id: id });
    },
  );

  server.registerTool(
    "review_recipe",
    {
      description: "Add or update the authenticated member's 1-to-5 star review.",
      inputSchema: reviewInput,
    },
    async ({ rating, comment, ...input }) =>
      toolResult(await reviewRecipe(ctx, selectedID(input), { rating, comment: comment ?? null })),
  );

  server.registerTool(
    "delete_recipe_review",
    {
      description: "Delete the authenticated member's review for a recipe.",
      inputSchema: recipeID,
    },
    async (input) => {
      const id = selectedID(input);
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
    return Response.json({ error: response.error }, { status: response.status });
  }

  const server = createServer(ctx);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}
