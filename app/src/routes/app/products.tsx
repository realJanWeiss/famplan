import { productsLoader } from "../../features/page-loaders";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { ProductsPanel } from "../../features/products/products";

export const Route = createFileRoute("/app/products")({
  loader: ({ context }) => productsLoader(context),
  component: function ProductsRoute() {
    return (
      <>
        <PageHeader
          title="Products"
          description="Keep a shared catalogue of the products that power recipes, inventory, and shopping."
        />
        <ProductsPanel />
      </>
    );
  },
});
