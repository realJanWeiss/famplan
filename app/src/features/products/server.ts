import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAppContext } from "../../server/context";
import {
  archiveProduct,
  createProduct,
  getProduct,
  listProducts,
  listUnits,
  updateProduct,
} from "./service";

const productID = z.object({ productID: z.number().int().positive() });
const productInput = z.object({
  name: z.string(),
  default_unit_code: z.string().nullable(),
});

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
  .validator(productInput)
  .handler(async ({ data }) => createProduct(await getAppContext(), data));

export const editProduct = createServerFn({ method: "POST" })
  .validator(productID.extend(productInput.shape))
  .handler(async ({ data }) => {
    const { productID: id, ...input } = data;
    return updateProduct(await getAppContext(), id, input);
  });

export const archiveProductByID = createServerFn({ method: "POST" })
  .validator(productID)
  .handler(async ({ data }) => archiveProduct(await getAppContext(), data.productID));
