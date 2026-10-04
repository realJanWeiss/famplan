import { afterEach, describe, expect, it, vi } from "vitest";
import { dehydrate, hydrate, onlineManager, QueryObserver } from "@tanstack/react-query";
import { getContext } from "../integrations/tanstack-query/root-provider";
import { meQueryOptions } from "./auth/queries";
import type { MeResponse } from "./auth/types";
import { productsQueryOptions } from "./products/queries";
import { getProducts, getUnits } from "./products/server";
import { getMealPlan } from "./meal-plan/server";
import { mealPlanLoader, productsLoader } from "./page-loaders";

vi.mock("./auth/server", () => ({ getMe: vi.fn() }));
vi.mock("./products/server", () => ({ getProducts: vi.fn(), getUnits: vi.fn() }));
vi.mock("./inventory/server", () => ({ getInventory: vi.fn() }));
vi.mock("./shopping/server", () => ({ getShoppingLists: vi.fn() }));
vi.mock("./todos/server", () => ({
  getTodos: vi.fn(),
  getTodoAssignees: vi.fn(),
  getTodoRecurrences: vi.fn(),
}));
vi.mock("./recipes/server", () => ({ getRecipes: vi.fn() }));
vi.mock("./meal-plan/server", () => ({ getMealPlan: vi.fn() }));
vi.mock("./dashboard/server", () => ({
  getExpiringStock: vi.fn(),
  getDueTasks: vi.fn(),
  getGroceryCount: vi.fn(),
}));

function context(id = 1) {
  const { queryClient } = getContext();
  const me = {
    user: { id: "user", username: "user", display_name: "User" },
    household: { id, name: "Family", timezone: "Pacific/Auckland", member_id: 10, role: "owner" },
    membership: { id: 10, role: "owner" },
    households: [],
    catalog: { id, name: "Catalog", role: "owner", household_ids: [id] },
    catalogs: [],
  } satisfies MeResponse;
  queryClient.setQueryData(meQueryOptions.queryKey, me);
  return { queryClient, me: queryClient.getQueryData(meQueryOptions.queryKey)! };
}

afterEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
  onlineManager.setOnline(true);
});

describe("page data loading", () => {
  it("deduplicates concurrent intent/navigation loads and the mounted query", async () => {
    const ctx = context();
    vi.mocked(getProducts).mockResolvedValue({ products: [] });
    vi.mocked(getUnits).mockResolvedValue({ units: [] });
    await Promise.all([productsLoader(ctx), productsLoader(ctx)]);
    const observer = new QueryObserver(ctx.queryClient, productsQueryOptions(true, 1));
    const unsubscribe = observer.subscribe(() => {});
    expect(observer.getCurrentResult().data).toEqual({ products: [] });
    expect(getProducts).toHaveBeenCalledTimes(1);
    expect(getUnits).toHaveBeenCalledTimes(1);
    unsubscribe();
    ctx.queryClient.clear();
  });

  it("hydrates loader data without fetching again on mount", async () => {
    const server = context();
    vi.mocked(getProducts).mockResolvedValue({ products: [] });
    vi.mocked(getUnits).mockResolvedValue({ units: [] });
    await productsLoader(server);
    const client = getContext().queryClient;
    hydrate(client, dehydrate(server.queryClient));
    const observer = new QueryObserver(client, productsQueryOptions(true, 1));
    const unsubscribe = observer.subscribe(() => {});
    expect(observer.getCurrentResult().isSuccess).toBe(true);
    expect(getProducts).toHaveBeenCalledTimes(1);
    unsubscribe();
    client.clear();
    server.queryClient.clear();
  });

  it("refetches invalidated data even within the freshness window", async () => {
    const ctx = context();
    vi.mocked(getProducts).mockResolvedValue({ products: [] });
    await productsLoader(ctx);
    await ctx.queryClient.invalidateQueries({ queryKey: ["products"] });
    await productsLoader(ctx);
    expect(getProducts).toHaveBeenCalledTimes(2);
    ctx.queryClient.clear();
  });

  it("retains failures for panel error handling and retries on later navigation", async () => {
    const ctx = context();
    vi.mocked(getProducts).mockRejectedValueOnce(new Error("unavailable"));
    await expect(productsLoader(ctx)).resolves.toBeUndefined();
    expect(ctx.queryClient.getQueryState(productsQueryOptions(true, 1).queryKey)?.status).toBe(
      "error",
    );
    vi.mocked(getProducts).mockResolvedValueOnce({ products: [] });
    await productsLoader(ctx);
    expect(ctx.queryClient.getQueryData(productsQueryOptions(true, 1).queryKey)).toEqual({
      products: [],
    });
    ctx.queryClient.clear();
  });

  it("skips obsolete household context and loads under the newly resolved household key", async () => {
    const ctx = context();
    const nextMe = { ...ctx.me, household: { ...ctx.me.household!, id: 2 } };
    ctx.queryClient.setQueryData(meQueryOptions.queryKey, nextMe);
    await productsLoader(ctx);
    expect(getProducts).not.toHaveBeenCalled();
    vi.mocked(getProducts).mockResolvedValue({ products: [] });
    await productsLoader({ ...ctx, me: ctx.queryClient.getQueryData(meQueryOptions.queryKey)! });
    expect(ctx.queryClient.getQueryData(productsQueryOptions(true, 1).queryKey)).toBeUndefined();
    expect(ctx.queryClient.getQueryData(productsQueryOptions(true, 2).queryKey)).toEqual({
      products: [],
    });
    ctx.queryClient.clear();
  });

  it("does not request household data for an authenticated account without membership", async () => {
    const ctx = context();
    const me = {
      ...ctx.me,
      household: null,
      membership: null,
      households: [],
      catalog: null,
      catalogs: [],
    };
    ctx.queryClient.setQueryData(meQueryOptions.queryKey, me);
    await productsLoader({ ...ctx, me });
    await mealPlanLoader({ ...ctx, me });
    expect(getProducts).not.toHaveBeenCalled();
    expect(getMealPlan).not.toHaveBeenCalled();
    ctx.queryClient.clear();
  });

  it("keeps queries idle until a household is available", async () => {
    const ctx = context();
    const me = { ...ctx.me, household: null, membership: null, households: [] };
    ctx.queryClient.setQueryData(meQueryOptions.queryKey, me);
    vi.mocked(getProducts).mockResolvedValue({ products: [] });
    vi.mocked(getUnits).mockResolvedValue({ units: [] });
    const current = ctx.queryClient.getQueryData(meQueryOptions.queryKey)!;
    await productsLoader({ ...ctx, me: current });
    await mealPlanLoader({ ...ctx, me: current });
    expect(getProducts).not.toHaveBeenCalled();
    expect(getMealPlan).not.toHaveBeenCalled();
    ctx.queryClient.clear();
  });

  it("does not block offline navigation on paused queries", async () => {
    const ctx = context();
    onlineManager.setOnline(false);
    await productsLoader(ctx);
    expect(getProducts).not.toHaveBeenCalled();
    ctx.queryClient.clear();
  });

  it("uses the household day or explicit search date for the initial week", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-27T23:00:00Z"));
    const ctx = context();
    vi.mocked(getMealPlan).mockResolvedValue({ items: [] });
    await mealPlanLoader(ctx);
    expect(getMealPlan).toHaveBeenLastCalledWith({
      data: { from_date: "2026-09-28", to_date: "2026-10-04" },
    });
    await mealPlanLoader(ctx, "2026-10-10");
    expect(getMealPlan).toHaveBeenLastCalledWith({
      data: { from_date: "2026-10-10", to_date: "2026-10-16" },
    });
    ctx.queryClient.clear();
  });
});
