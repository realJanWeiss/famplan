import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { SharingPanel } from "../../features/auth/catalogs";
import { FamilyAccounts } from "../../features/auth/family-accounts";
import { useSession } from "../../features/auth/use-session";

export const Route = createFileRoute("/app/sharing")({
  component: function SharingRoute() {
    const { household, membership } = useSession();
    const canCreateAccounts = membership?.role === "owner" || membership?.role === "admin";
    return (
      <>
        <PageHeader
          title="Sharing"
          eyebrow={household?.name}
          description={
            canCreateAccounts
              ? "Manage family accounts and share recipes and products."
              : "Share recipes and products with another household."
          }
        />
        {household && canCreateAccounts && (
          <FamilyAccounts key={household.id} household={household} />
        )}
        <SharingPanel />
      </>
    );
  },
});
