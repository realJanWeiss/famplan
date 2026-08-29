import { createFileRoute } from "@tanstack/react-router";
import { FeaturePlaceholder } from "../../components/layout/feature-placeholder";

export const Route = createFileRoute("/app/todos")({
  component: () => (
    <FeaturePlaceholder
      eyebrow="Keep life moving"
      title="Todos"
      description="Share the jobs, reminders, and recurring household maintenance that belong to everyone."
      icon="✓"
      relatedRoute="/app/products"
      relatedLabel="Prepare your products"
    />
  ),
});
