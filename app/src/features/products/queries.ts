import { queryOptions } from "@tanstack/react-query";
import { getProducts, getUnits } from "./server";

export const unitsQueryOptions = queryOptions({
  queryKey: ["units"],
  queryFn: getUnits,
  // The shared unit catalogue changes through migrations, not household edits.
  staleTime: 24 * 60 * 60 * 1000,
  gcTime: 24 * 60 * 60 * 1000,
});

export function productsQueryOptions(includeArchived: boolean, householdID: number | undefined) {
  return queryOptions({
    queryKey: ["products", householdID, includeArchived],
    queryFn: () => getProducts({ data: { includeArchived } }),
    enabled: householdID !== undefined,
  });
}
