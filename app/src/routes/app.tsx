import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";
import { AppLoading, AppShell } from "../components/layout/app-shell";
import { useSession } from "../features/auth/use-session";

export const Route = createFileRoute("/app")({
  component: function AppLayout() {
    const session = useSession();

    if (session.checkingSession) {
      return <AppLoading />;
    }

    if (!session.authenticated || session.needsLogin) {
      return <Navigate to="/" replace />;
    }

    if (session.loading || !session.user || !session.household) {
      return <AppLoading />;
    }

    return (
      <AppShell
        household={session.household}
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
