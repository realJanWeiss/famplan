import { useEffect } from "react";
import { clearShoppingOfflineData } from "../features/shopping/offline";
import { createFileRoute, Navigate, Outlet, redirect } from "@tanstack/react-router";
import { AppLoading, AppShell } from "../components/layout/app-shell";
import { meQueryOptions } from "../features/auth/queries";
import { HouseholdSetup } from "../features/auth/household-setup";
import { useSession } from "../features/auth/use-session";

export const Route = createFileRoute("/app")({
  headers: () => ({ "Cache-Control": "private, no-store" }),
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.query({ ...meQueryOptions, staleTime: "static" });
    if (!me) {
      throw redirect({ to: "/" });
    }
    return { me };
  },
  component: function AppLayout() {
    const session = useSession();
    useEffect(() => {
      if (session.needsLogin) clearShoppingOfflineData();
    }, [session.needsLogin]);

    if (session.checkingSession) {
      return <AppLoading />;
    }

    if (!session.authenticated || session.needsLogin) {
      return <Navigate to="/" replace />;
    }

    if (session.loading || !session.user) {
      return <AppLoading />;
    }

    if (!session.household) {
      return <HouseholdSetup user={session.user} onSignOut={session.signOut} />;
    }

    return (
      <AppShell
        key={`${session.user.id}:${session.household?.id ?? "account"}`}
        household={session.household ?? null}
        households={session.households}
        role={session.membership?.role}
        user={session.user}
        onSignOut={session.signOut}
        onHouseholdChange={session.selectHousehold}
      >
        <Outlet />
      </AppShell>
    );
  },
});
