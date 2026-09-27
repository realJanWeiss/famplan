import { queryOptions } from "@tanstack/react-query";
import { getRecipes } from "./server";

export function recipesQueryOptions(householdID: number | undefined) {
  return queryOptions({
    queryKey: ["recipes", householdID],
    queryFn: () => getRecipes(),
    enabled: householdID !== undefined,
  });
}
