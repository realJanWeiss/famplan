import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { InventoryPanel } from "../../features/inventory/inventory";

export const Route = createFileRoute("/app/inventory")({
  component: function InventoryRoute() {
    return (
      <>
        <PageHeader
          eyebrow="What is at home"
          title="Inventory"
          description="Track what you have, how much is left, and what should be used soon."
        />
        <InventoryPanel />
      </>
    );
  },
});
