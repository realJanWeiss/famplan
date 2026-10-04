import {
  householdDefaultCatalog,
  householdItemCatalog,
  householdSelectedCatalog,
} from "../../server/catalog-context";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  getSessionContext,
  requireHouseholdContext,
  selectHouseholdContext,
} from "../../server/context";

import { productInputSchema } from "./schema";
import {
  archiveProduct,
  createProduct,
  deleteProduct,
  getProduct,
  listHouseholdProducts,
  listUnits,
  unarchiveProduct,
  updateProduct,
} from "./service";

async function context(householdId?: number) {
  const account = await getSessionContext();
  return householdId === undefined
    ? requireHouseholdContext(account)
    : selectHouseholdContext(account, householdId);
}

const scope = { householdId: z.number().int().positive().optional() };
const productID = z.object({ productID: z.number().int().positive(), ...scope });
export const getUnits = createServerFn({ method: "GET" }).handler(async () => {
  return listUnits(await context());
});

export const getProducts = createServerFn({ method: "GET" })
  .validator(
    z.object({
      includeArchived: z.boolean().default(false),
      ...scope,
      catalogId: z.number().int().positive().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const ctx = await context(data.householdId);
    const result = await listHouseholdProducts(ctx, data.includeArchived);
    if (data.catalogId !== undefined) {
      await householdSelectedCatalog(ctx, data.catalogId);
      return {
        products: result.products.filter((product) => product.catalog_id === data.catalogId),
      };
    }
    return result;
  });

export const getProductByID = createServerFn({ method: "GET" })
  .validator(productID)
  .handler(async ({ data }) =>
    getProduct(
      await householdItemCatalog(await context(data.householdId), "product", data.productID),
      data.productID,
    ),
  );

export const addProduct = createServerFn({ method: "POST" })
  .validator(
    productInputSchema.extend({ ...scope, catalogId: z.number().int().positive().optional() }),
  )
  .handler(async ({ data }) => {
    const ctx = await context(data.householdId);
    const catalog =
      data.catalogId === undefined
        ? await householdDefaultCatalog(ctx)
        : await householdSelectedCatalog(ctx, data.catalogId);
    return createProduct(catalog, data);
  });

export const editProduct = createServerFn({ method: "POST" })
  .validator(productID.extend(productInputSchema.shape))
  .handler(async ({ data }) => {
    const { productID: id, householdId, ...input } = data;
    return updateProduct(
      await householdItemCatalog(await context(householdId), "product", id),
      id,
      input,
    );
  });

export const archiveProductByID = createServerFn({ method: "POST" })
  .validator(productID)
  .handler(async ({ data }) =>
    archiveProduct(
      await householdItemCatalog(await context(data.householdId), "product", data.productID),
      data.productID,
    ),
  );

export const unarchiveProductByID = createServerFn({ method: "POST" })
  .validator(productID)
  .handler(async ({ data }) =>
    unarchiveProduct(
      await householdItemCatalog(await context(data.householdId), "product", data.productID),
      data.productID,
    ),
  );

export const deleteProductByID = createServerFn({ method: "POST" })
  .validator(productID)
  .handler(async ({ data }) => {
    await deleteProduct(
      await householdItemCatalog(await context(data.householdId), "product", data.productID),
      data.productID,
    );
    return { deleted: true, product_id: data.productID };
  });
