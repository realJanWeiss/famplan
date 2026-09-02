import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { MealPlanPanel } from "../../features/meal-plan/meal-plan";

export const Route = createFileRoute("/app/meal-plan")({
  component: function MealPlanRoute() {
    return (
      <>
        <PageHeader
          eyebrow="Plan the week"
          title="Meal plan"
          description="Give each day a little shape with breakfast, lunch, and dinner in one shared view."
        />
        <MealPlanPanel />
      </>
    );
  },
});
