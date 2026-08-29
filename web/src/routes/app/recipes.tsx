import { createFileRoute } from "@tanstack/react-router";
import { FeaturePlaceholder } from "../../components/layout/feature-placeholder";

export const Route = createFileRoute("/app/recipes")({
  component: () => (
    <FeaturePlaceholder
      eyebrow="Cook together"
      title="Recipes"
      description="Collect the recipes your family reaches for, with ingredients, steps, servings, and reviews."
      icon="♧"
      relatedRoute="/app/products"
      relatedLabel="Prepare your products"
    />
  ),
});
