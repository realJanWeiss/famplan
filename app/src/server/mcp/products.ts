import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { productInputSchema, productsCreateInputSchema } from "../../features/products/schema";
import {
  archiveProduct,
  createProduct,
  createProducts,
  deleteProduct,
  getProduct,
  listProducts,
  listUnits,
  unarchiveProduct,
  updateProduct,
} from "../../features/products/service";
import type { SessionContext } from "../context";
import {
  additiveAnnotations,
  mutationAnnotations,
  readOnlyAnnotations,
  registerCatalogTool,
  registerTool,
  toolResult,
} from "./shared";

const productID = z.object({ product_id: z.number().int().positive() });

const productUpdateInput = productID.extend(productInputSchema.partial().shape);

export function registerProductTools(server: McpServer, context: SessionContext) {
  registerCatalogTool(
    server,
    context,
    "create_products",
    {
      annotations: additiveAnnotations,
      description:
        "Create up to 50 catalog products atomically in one call. Prefer this over repeated create_product calls for missing recipe ingredients. Returns products in input order; any invalid or duplicate product rejects the entire batch. Repeating a successful request conflicts.",
      inputSchema: productsCreateInputSchema,
    },
    async (ctx, { products }) => toolResult(await createProducts(ctx, products)),
  );
  registerTool(
    server,
    "list_units",
    {
      annotations: readOnlyAnnotations,
      description: "List the units available for products and recipes.",
    },
    async () => toolResult(await listUnits(context)),
  );

  registerCatalogTool(
    server,
    context,
    "list_products",
    {
      annotations: readOnlyAnnotations,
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
      annotations: readOnlyAnnotations,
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
      annotations: additiveAnnotations,
      description:
        "Create one catalog product with an optional default unit. For multiple missing ingredients prefer create_products.",
      inputSchema: productInputSchema,
    },
    async (ctx, input) => toolResult(await createProduct(ctx, input)),
  );

  registerCatalogTool(
    server,
    context,
    "update_product",
    {
      annotations: mutationAnnotations,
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
      annotations: { ...mutationAnnotations, idempotentHint: true },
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
      annotations: { ...mutationAnnotations, idempotentHint: true },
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
      annotations: mutationAnnotations,
      description: "Permanently delete an unreferenced catalog product.",
      inputSchema: productID,
    },
    async (ctx, { product_id }) => {
      await deleteProduct(ctx, product_id);
      return toolResult({ deleted: true, product_id });
    },
  );
}
