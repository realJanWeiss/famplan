import { onlineManager, type QueryClient } from "@tanstack/react-query";
import type { MeResponse } from "./auth/types";
import { meQueryOptions } from "./auth/queries";
import { productsQueryOptions, unitsQueryOptions } from "./products/queries";
import { inventoryQueryOptions } from "./inventory/queries";
import { shoppingListsQueryOptions } from "./shopping/queries";
import { todosQueryOptions } from "./todos/queries";
import { recipesQueryOptions } from "./recipes/queries";
import { mealPlanQueryOptions } from "./meal-plan/queries";
import {
  dueTasksQueryOptions,
  expiringStockQueryOptions,
  groceryCountQueryOptions,
} from "./dashboard/queries";
import { addDays, householdToday } from "../lib/dates";

type PageContext = { queryClient: QueryClient; me: MeResponse };

async function load(
  context: PageContext,
  queries: (
    me: MeResponse & {
      household: NonNullable<MeResponse["household"]>;
      membership: NonNullable<MeResponse["membership"]>;
    },
  ) => Promise<unknown>[],
) {
  // Let mounted queries/offline shopping handle offline navigation. Awaiting a
  // paused query here would prevent the page from mounting until reconnection.
  if (!onlineManager.isOnline() || !context.me.household || !context.me.membership) return;
  // A household switch may have replaced the session while this route loaded.
  if (context.queryClient.getQueryData(meQueryOptions.queryKey) !== context.me) return;
  // Keep errors in Query's cache for the existing per-panel error/retry UI.
  // query() shares in-flight requests and respects the client's staleTime.
  await Promise.allSettled(
    queries({ ...context.me, household: context.me.household, membership: context.me.membership }),
  );
}

export function productsLoader(context: PageContext) {
  return load(context, (me) => [
    context.queryClient.query(productsQueryOptions(true, me.household.id)),
    context.queryClient.query(unitsQueryOptions),
  ]);
}

export function inventoryLoader(context: PageContext) {
  return load(context, (me) => [context.queryClient.query(inventoryQueryOptions(me.household.id))]);
}

export function shoppingLoader(context: PageContext) {
  // Product/unit pickers and transfer history remain component-driven.
  return load(context, (me) => [
    context.queryClient.query(shoppingListsQueryOptions(me.household.id)),
  ]);
}

export function todosLoader(context: PageContext) {
  // Assignees, recurrence management and non-default filters remain deferred.
  return load(context, (me) => [
    context.queryClient.query(todosQueryOptions(me.household.id, "all", "open")),
  ]);
}

export function recipesLoader(context: PageContext) {
  // Availability and editor catalogues should not block the recipe list.
  return load(context, (me) => [context.queryClient.query(recipesQueryOptions(me.household.id))]);
}

export function mealPlanLoader(context: PageContext, date?: string) {
  return load(context, (me) => {
    const day = date ?? householdToday(me.household.timezone);
    return [context.queryClient.query(mealPlanQueryOptions(me.household.id, day, addDays(day, 6)))];
  });
}

export function todayLoader(context: PageContext) {
  return load(context, ({ household, membership }) => {
    const today = householdToday(household.timezone);
    return [
      context.queryClient.query(mealPlanQueryOptions(household.id, today, today)),
      context.queryClient.query(expiringStockQueryOptions(household.id, today)),
      context.queryClient.query(dueTasksQueryOptions(household.id, membership.id, today)),
      context.queryClient.query(groceryCountQueryOptions(household.id)),
    ];
  });
}
