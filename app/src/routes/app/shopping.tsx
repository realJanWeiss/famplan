import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { ShoppingPanel } from "../../features/shopping/shopping";

export const Route = createFileRoute("/app/shopping")({
  component: function ShoppingRoute() {
    return (
      <>
        <PageHeader
          eyebrow="Shop as a team"
          title="Shopping"
          description="Keep the next grocery run visible to everyone, with notes and check-offs in one list."
        />
        <ShoppingPanel />
      </>
    );
  },
});
