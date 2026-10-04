import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { SharingPanel } from "../../features/auth/catalogs";
import { useSession } from "../../features/auth/use-session";

export const Route = createFileRoute("/app/sharing")({
  component: function SharingRoute() {
    const household = useSession().household;
    return (
      <>
        <PageHeader
          title="Sharing"
          eyebrow={household?.name}
          description="Share recipes and products with another household."
        />
        <SharingPanel />
      </>
    );
  },
});
