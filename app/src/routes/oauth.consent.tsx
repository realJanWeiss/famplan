import { createFileRoute } from "@tanstack/react-router";
import { OAuthConsent } from "../features/auth/oauth-pages";

export const Route = createFileRoute("/oauth/consent")({
  headers: () => ({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" }),
  validateSearch: (search: Record<string, unknown>) => ({
    client_id: typeof search.client_id === "string" ? search.client_id : "",
    scope: typeof search.scope === "string" ? search.scope : "",
  }),
  component: function ConsentRoute() {
    const search = Route.useSearch();
    return <OAuthConsent clientId={search.client_id} />;
  },
});
