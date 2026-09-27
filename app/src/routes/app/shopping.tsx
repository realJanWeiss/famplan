import { shoppingLoader } from "../../features/page-loaders";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { ShoppingPanel } from "../../features/shopping/shopping";

export const Route = createFileRoute("/app/shopping")({
  loader: ({ context }) => shoppingLoader(context),
  component: function ShoppingRoute() {
    return (
      <>
        <PageHeader title="Shop" />
        <ShoppingPanel />
      </>
    );
  },
});
