import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { PageHeader } from "../../components/layout/app-shell";
import { InventoryPanel } from "../../features/inventory/inventory";

export const Route = createFileRoute("/app/inventory")({
  validateSearch: z.object({ item: z.number().int().positive().optional().catch(undefined) }),
  component: function InventoryRoute() {
    const search = Route.useSearch();
    return (
      <>
        <PageHeader
          eyebrow="What is at home"
          title="At home"
          description="See what is here. Use what needs using."
        />
        <InventoryPanel initialItemID={search.item} />
      </>
    );
  },
});
