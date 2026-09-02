import { queryOptions } from "@tanstack/react-query";
import { getProducts, getUnits } from "./server";

export const unitsQueryOptions = queryOptions({
  queryKey: ["units"],
  queryFn: getUnits,
});

export function productsQueryOptions(includeArchived: boolean) {
  return queryOptions({
    queryKey: ["products", includeArchived],
    queryFn: () => getProducts({ data: { includeArchived } }),
  });
}
