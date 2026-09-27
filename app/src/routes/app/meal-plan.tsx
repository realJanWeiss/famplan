import { mealPlanLoader } from "../../features/page-loaders";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { MealsNavigation, PageHeader } from "../../components/layout/app-shell";
import { MealPlanPanel } from "../../features/meal-plan/meal-plan";

export const Route = createFileRoute("/app/meal-plan")({
  validateSearch: z.object({
    date: z.iso.date().optional().catch(undefined),
    slot: z.enum(["breakfast", "lunch", "dinner"]).optional().catch(undefined),
  }),
  loaderDeps: ({ search }) => ({ date: search.date }),
  loader: ({ context, deps }) => mealPlanLoader(context, deps.date),
  component: function MealPlanRoute() {
    const search = Route.useSearch();
    return (
      <>
        <PageHeader title="Meals" />
        <MealsNavigation value="week">
          <MealPlanPanel
            key={`${search.date ?? "current"}:${search.slot ?? "browse"}`}
            initialDate={search.date}
            initialSlot={search.slot}
          />
        </MealsNavigation>
      </>
    );
  },
});
