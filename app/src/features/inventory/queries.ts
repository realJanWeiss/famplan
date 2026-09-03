import { queryOptions } from "@tanstack/react-query";
import { getInventory } from "./server";

export function inventoryQueryOptions(householdID: number | undefined) {
  return queryOptions({
    queryKey: ["inventory", householdID],
    queryFn: getInventory,
    enabled: householdID !== undefined,
  });
}
