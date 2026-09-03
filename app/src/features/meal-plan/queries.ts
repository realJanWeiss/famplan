import { queryOptions } from "@tanstack/react-query";
import { getMealPlan } from "./server";

export function mealPlanQueryOptions(householdID: number | undefined) {
  return queryOptions({
    queryKey: ["meal-plan", householdID],
    queryFn: getMealPlan,
    enabled: householdID !== undefined,
  });
}
