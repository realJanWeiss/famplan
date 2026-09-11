import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAppContext } from "../../server/context";
import { productInputSchema } from "./schema";
import {
  archiveProduct,
  createProduct,
  deleteProduct,
  getProduct,
  listProducts,
  listUnits,
  unarchiveProduct,
  updateProduct,
} from "./service";

const productID = z.object({ productID: z.number().int().positive() });
export const getUnits = createServerFn({ method: "GET" }).handler(async () => {
  return listUnits(await getAppContext());
});

export const getProducts = createServerFn({ method: "GET" })
  .validator(z.object({ includeArchived: z.boolean().default(false) }))
  .handler(async ({ data }) => listProducts(await getAppContext(), data.includeArchived));

export const getProductByID = createServerFn({ method: "GET" })
  .validator(productID)
  .handler(async ({ data }) => getProduct(await getAppContext(), data.productID));

export const addProduct = createServerFn({ method: "POST" })
  .validator(productInputSchema)
  .handler(async ({ data }) => createProduct(await getAppContext(), data));

export const editProduct = createServerFn({ method: "POST" })
  .validator(productID.extend(productInputSchema.shape))
  .handler(async ({ data }) => {
    const { productID: id, ...input } = data;
    return updateProduct(await getAppContext(), id, input);
  });

export const archiveProductByID = createServerFn({ method: "POST" })
  .validator(productID)
  .handler(async ({ data }) => archiveProduct(await getAppContext(), data.productID));

export const unarchiveProductByID = createServerFn({ method: "POST" })
  .validator(productID)
  .handler(async ({ data }) => unarchiveProduct(await getAppContext(), data.productID));

export const deleteProductByID = createServerFn({ method: "POST" })
  .validator(productID)
  .handler(async ({ data }) => {
    await deleteProduct(await getAppContext(), data.productID);
    return { deleted: true, product_id: data.productID };
  });
