import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { productInputSchema } from "../../features/products/schema";
import {
  archiveProduct,
  createProduct,
  deleteProduct,
  getProduct,
  listProducts,
  listUnits,
  unarchiveProduct,
  updateProduct,
} from "../../features/products/service";
import type { AppContext } from "../context";
import { registerTool, toolResult } from "./shared";

const productID = z.object({ product_id: z.number().int().positive() });

const productUpdateInput = productID.extend(productInputSchema.partial().shape);

export function registerProductTools(server: McpServer, ctx: AppContext) {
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
      inputSchema: productInputSchema,
    },
    async (input) => toolResult(await createProduct(ctx, input)),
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
    "unarchive_product",
    {
      description: "Restore an archived household product.",
      inputSchema: productID,
    },
    async ({ product_id }) => toolResult(await unarchiveProduct(ctx, product_id)),
  );

  registerTool(
    server,
    "delete_product",
    {
      description: "Permanently delete an unreferenced household product.",
      inputSchema: productID,
    },
    async ({ product_id }) => {
      await deleteProduct(ctx, product_id);
      return toolResult({ deleted: true, product_id });
    },
  );
}
