import { useSession } from "../../features/auth/use-session";
import { productsLoader } from "../../features/page-loaders";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { ProductsPanel } from "../../features/products/products";

export const Route = createFileRoute("/app/products")({
  loader: ({ context }) => productsLoader(context),
  component: function ProductsRoute() {
    const household = useSession().household;
    return (
      <>
        <PageHeader
          eyebrow={household?.name}
          title="Products"
          description="Products for your recipes, stock, and shopping."
        />
        <ProductsPanel />
      </>
    );
  },
});
