import { createFileRoute } from "@tanstack/react-router";
import { FeaturePlaceholder } from "../../components/layout/feature-placeholder";

export const Route = createFileRoute("/app/meal-plan")({
  component: () => (
    <FeaturePlaceholder
      eyebrow="Plan the week"
      title="Meal plan"
      description="Give each day a little shape with breakfast, lunch, and dinner in one shared view."
      icon="◷"
      relatedRoute="/app/products"
      relatedLabel="Prepare your products"
    />
  ),
});
