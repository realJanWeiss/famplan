import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { MealsNavigation, PageHeader } from "../../components/layout/app-shell";
import { MealPlanPanel } from "../../features/meal-plan/meal-plan";

export const Route = createFileRoute("/app/meal-plan")({
  validateSearch: z.object({
    date: z.iso.date().optional().catch(undefined),
    slot: z.enum(["breakfast", "lunch", "dinner"]).optional().catch(undefined),
  }),
  component: function MealPlanRoute() {
    const search = Route.useSearch();
    return (
      <>
        <PageHeader
          eyebrow="Plan the week"
          title="Meals"
          description="Give each day a little shape with breakfast, lunch, and dinner in one shared view."
        />
        <MealsNavigation />
        <MealPlanPanel
          key={`${search.date ?? "current"}:${search.slot ?? "browse"}`}
          initialDate={search.date}
          initialSlot={search.slot}
        />
      </>
    );
  },
});
