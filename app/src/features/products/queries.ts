import { queryOptions } from "@tanstack/react-query";
import { getProducts, getUnits } from "./server";

export const unitsQueryOptions = queryOptions({
  queryKey: ["units"],
  queryFn: getUnits,
  // The shared unit catalogue changes through migrations, not household edits.
  staleTime: 24 * 60 * 60 * 1000,
  gcTime: 24 * 60 * 60 * 1000,
});

export function productsQueryOptions(
  includeArchived: boolean,
  scopeID: number | undefined,
  scope: "household" | "catalog" = "household",
  householdID?: number,
) {
  return queryOptions({
    queryKey: ["products", scope, scopeID, includeArchived, householdID],
    queryFn: () =>
      getProducts({
        data: {
          includeArchived,
          ...(scope === "catalog"
            ? { catalogId: scopeID, householdId: householdID }
            : { householdId: scopeID }),
        },
      }),
    enabled: scopeID !== undefined,
  });
}
