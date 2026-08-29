import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { useSession } from "../../features/auth/use-session";
import { ProductsPanel } from "../../features/products/products";

export const Route = createFileRoute("/app/products")({
  component: function ProductsRoute() {
    const session = useSession();
    const token = session.token;

    if (!token) {
      return null;
    }

    return (
      <>
        <PageHeader
          eyebrow="Household pantry"
          title="Products"
          description="Keep a shared catalogue of the products that power recipes, inventory, and shopping."
        />
        <ProductsPanel token={token} />
      </>
    );
  },
});
