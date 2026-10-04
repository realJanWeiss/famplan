import type { QueryClient } from "@tanstack/react-query";
import { addProduct, getProducts } from "./server";
import { normalizeProductName } from "./product-name";

/** Resolve free text only when its owning form is submitted. */
export async function resolveProduct({
  productID,
  name,
  unitCode,
  householdID,
  catalogID,
  queryClient,
}: {
  productID: string;
  name: string;
  unitCode: string;
  householdID?: number;
  catalogID?: number;
  queryClient: QueryClient;
}) {
  if (productID) return Number(productID);
  const normalized = normalizeProductName(name);
  if (!normalized) throw new Error("Enter a product name.");
  const scope = { includeArchived: true, householdId: householdID, catalogId: catalogID };
  const findExisting = async () => {
    const result = await getProducts({ data: scope });
    const matches = result.products.filter((product) => product.normalized_name === normalized);
    const product = matches.find((item) => !item.archived_at) ?? matches[0];
    if (product?.archived_at)
      throw new Error(`“${product.name}” is archived. Restore it in Products before using it.`);
    return product;
  };
  let product = await findExisting();
  if (!product) {
    try {
      product = await addProduct({
        data: {
          name: name.trim().replace(/\s+/g, " "),
          default_unit_code: unitCode || null,
          householdId: householdID,
          catalogId: catalogID,
        },
      });
    } catch (error) {
      // Another household member may have submitted the same name meanwhile.
      product = await findExisting();
      if (!product) throw error;
    }
  }
  await queryClient.invalidateQueries({ queryKey: ["products"] });
  return product.id;
}
