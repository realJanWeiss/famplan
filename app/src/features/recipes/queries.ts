import { queryOptions } from "@tanstack/react-query";
import { getRecipes } from "./server";

export function recipesQueryOptions(householdID: number | undefined) {
  return queryOptions({
    queryKey: ["recipes", "household", householdID],
    queryFn: () => getRecipes({ data: { householdId: householdID } }),
    enabled: householdID !== undefined,
  });
}
