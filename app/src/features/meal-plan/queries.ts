import { queryOptions } from "@tanstack/react-query";
import { getMealPlan } from "./server";

export const mealPlanQueryOptions = queryOptions({
  queryKey: ["meal-plan"],
  queryFn: getMealPlan,
});
