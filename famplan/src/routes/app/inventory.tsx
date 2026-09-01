import { createFileRoute } from "@tanstack/react-router";
import { FeaturePlaceholder } from "../../components/layout/feature-placeholder";

export const Route = createFileRoute("/app/inventory")({
  component: () => (
    <FeaturePlaceholder
      eyebrow="What is at home"
      title="Inventory"
      description="Track what you have, how much is left, and what should be used soon."
      icon="▣"
      relatedRoute="/app/products"
      relatedLabel="Prepare your products"
    />
  ),
});
