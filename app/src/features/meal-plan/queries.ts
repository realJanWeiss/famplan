import { queryOptions } from "@tanstack/react-query";
import { getMealPlan } from "./server";

export function mealPlanQueryOptions(
  householdID: number | undefined,
  fromDate: string,
  toDate: string,
) {
  return queryOptions({
    queryKey: ["meal-plan", householdID, fromDate, toDate],
    queryFn: () => getMealPlan({ data: { from_date: fromDate, to_date: toDate } }),
    enabled: householdID !== undefined && Boolean(fromDate) && Boolean(toDate),
  });
}
