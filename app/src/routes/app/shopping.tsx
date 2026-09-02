import { createFileRoute } from "@tanstack/react-router";
import { featurePlaceholderRoute } from "../../components/layout/feature-placeholder";

export const Route = createFileRoute("/app/shopping")(
  featurePlaceholderRoute({
    eyebrow: "Shop as a team",
    title: "Shopping",
    description:
      "Keep the next grocery run visible to everyone, with notes and check-offs in one list.",
    icon: "🛒",
    relatedRoute: "/app/products",
    relatedLabel: "Prepare your products",
  }),
);
