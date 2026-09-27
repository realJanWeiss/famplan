import { queryOptions } from "@tanstack/react-query";
import { getDueTasks, getExpiringStock, getGroceryCount } from "./server";

// Feature prefixes keep existing mutation invalidations working for dashboard summaries.
export function expiringStockQueryOptions(householdID: number | undefined, date: string) {
  return queryOptions({
    queryKey: ["inventory", householdID, "expiring", date],
    queryFn: () => getExpiringStock({ data: { date } }),
    enabled: householdID !== undefined,
  });
}
export function dueTasksQueryOptions(
  householdID: number | undefined,
  memberID: number | undefined,
  date: string,
) {
  return queryOptions({
    queryKey: ["todos", householdID, "due", memberID, date],
    queryFn: () => getDueTasks({ data: { date } }),
    enabled: householdID !== undefined && memberID !== undefined,
  });
}
export function groceryCountQueryOptions(householdID: number | undefined) {
  return queryOptions({
    queryKey: ["shopping-lists", householdID, "grocery-count"],
    queryFn: getGroceryCount,
    enabled: householdID !== undefined,
  });
}
