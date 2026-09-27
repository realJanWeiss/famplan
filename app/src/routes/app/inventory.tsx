import { inventoryLoader } from "../../features/page-loaders";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { PageHeader } from "../../components/layout/app-shell";
import { InventoryPanel } from "../../features/inventory/inventory";

export const Route = createFileRoute("/app/inventory")({
  validateSearch: z.object({ item: z.number().int().positive().optional().catch(undefined) }),
  loader: ({ context }) => inventoryLoader(context),
  component: function InventoryRoute() {
    const search = Route.useSearch();
    return (
      <>
        <PageHeader title="At home" />
        <InventoryPanel initialItemID={search.item} />
      </>
    );
  },
});
