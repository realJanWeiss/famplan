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
import type { SessionContext } from "../context";
import { registerCatalogTool, registerTool, toolResult } from "./shared";

const productID = z.object({ product_id: z.number().int().positive() });

const productUpdateInput = productID.extend(productInputSchema.partial().shape);

export function registerProductTools(server: McpServer, context: SessionContext) {
  registerTool(
    server,
    "list_units",
    { description: "List the units available for products and recipes." },
    async () => toolResult(await listUnits(context)),
  );

  registerCatalogTool(
    server,
    context,
    "list_products",
    {
      description: "List products in the specified catalog.",
      inputSchema: { include_archived: z.boolean().default(false) },
    },
    async (ctx, { include_archived }) => toolResult(await listProducts(ctx, include_archived)),
  );

  registerCatalogTool(
    server,
    context,
    "get_product",
    {
      description: "Get one product from the specified catalog by ID.",
      inputSchema: productID,
    },
    async (ctx, { product_id }) => toolResult(await getProduct(ctx, product_id)),
  );

  registerCatalogTool(
    server,
    context,
    "create_product",
    {
      description: "Create a catalog product with an optional default unit.",
      inputSchema: productInputSchema,
    },
    async (ctx, input) => toolResult(await createProduct(ctx, input)),
  );

  registerCatalogTool(
    server,
    context,
    "update_product",
    {
      description: "Update a catalog product's name or default unit.",
      inputSchema: productUpdateInput,
    },
    async (ctx, input) => {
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

  registerCatalogTool(
    server,
    context,
    "archive_product",
    {
      description: "Archive a catalog product.",
      inputSchema: productID,
    },
    async (ctx, { product_id }) => toolResult(await archiveProduct(ctx, product_id)),
  );

  registerCatalogTool(
    server,
    context,
    "unarchive_product",
    {
      description: "Restore an archived catalog product.",
      inputSchema: productID,
    },
    async (ctx, { product_id }) => toolResult(await unarchiveProduct(ctx, product_id)),
  );

  registerCatalogTool(
    server,
    context,
    "delete_product",
    {
      description: "Permanently delete an unreferenced catalog product.",
      inputSchema: productID,
    },
    async (ctx, { product_id }) => {
      await deleteProduct(ctx, product_id);
      return toolResult({ deleted: true, product_id });
    },
  );
}
