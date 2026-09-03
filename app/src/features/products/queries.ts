import { queryOptions } from "@tanstack/react-query";
import { getProducts, getUnits } from "./server";

export const unitsQueryOptions = queryOptions({
  queryKey: ["units"],
  queryFn: getUnits,
});

export function productsQueryOptions(includeArchived: boolean, householdID: number | undefined) {
  return queryOptions({
    queryKey: ["products", householdID, includeArchived],
    queryFn: () => getProducts({ data: { includeArchived } }),
    enabled: householdID !== undefined,
  });
}
