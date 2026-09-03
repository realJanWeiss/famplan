import { queryOptions } from "@tanstack/react-query";
import { getShoppingLists } from "./server";

export function shoppingListsQueryOptions(householdID: number | undefined) {
  return queryOptions({
    queryKey: ["shopping-lists", householdID],
    queryFn: getShoppingLists,
    enabled: householdID !== undefined,
  });
}
