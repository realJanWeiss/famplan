import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "../../components/ui/button";
import { Panel } from "../../components/ui/panel";
import { FormError } from "../../components/ui/text";
import { LoginCard } from "./session";
import { getConsentClient } from "./oauth-server";
import { useHydrated } from "../../lib/use-hydrated";
import styles from "../../components/layout/public-page.module.css";
import cardStyles from "./session.module.css";
import consentStyles from "./oauth-pages.module.css";

async function oauthAction(path: string, body: Record<string, unknown>) {
  const response = await fetch(`/api/auth/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, oauth_query: window.location.search.slice(1) }),
  });
  const data = (await response.json()) as { url?: string; redirect_uri?: string };
  const target = data.redirect_uri ?? data.url;
  if (!response.ok || !target) throw new Error("Could not continue authorization");
  window.location.assign(target);
}

export function OAuthLogin() {
  const login = useMutation({
    mutationFn: (values: { username: string; password: string }) =>
      oauthAction("sign-in/username", values),
  });
  return (
    <main className={styles.shell}>
      <h1 className={styles.title}>Connect to Famplan</h1>
      <p>Sign in to review your MCP client&apos;s access request.</p>
      <LoginCard
        onSubmit={(values) => login.mutate(values)}
        busy={login.isPending}
        error={login.isError}
      />
    </main>
  );
}

export function OAuthConsent({ clientId }: { clientId: string }) {
  const hydrated = useHydrated();
  const client = useQuery({
    queryKey: ["oauth-consent-client", clientId],
    queryFn: () =>
      getConsentClient({ data: { clientId, oauthQuery: window.location.search.slice(1) } }),
    enabled: hydrated,
    retry: false,
  });
  const consent = useMutation({
    mutationFn: (accept: boolean) => oauthAction("oauth2/consent", { accept }),
  });
  return (
    <main className={`${styles.shell} ${consentStyles.consentPage}`}>
      <h1 className={styles.title}>Approve MCP access</h1>
      <Panel className={consentStyles.consentCard} aria-labelledby="consent-client-heading">
        {client.isPending && <p>Loading client…</p>}
        {client.isError && (
          <FormError>
            This authorization request is unavailable. Reconnect from your MCP client.
          </FormError>
        )}
        {client.data && (
          <>
            <div className={consentStyles.client}>
              <h2 className={cardStyles.loginTitle} id="consent-client-heading">
                {client.data.name}
              </h2>
              <p>This client is requesting access to your Famplan account.</p>
            </div>
            <ul className={consentStyles.permissions}>
              {client.data.scopes.includes("mcp:tools") && (
                <li>
                  Read and change data using Famplan tools in your accessible households and
                  collections.
                </li>
              )}
              {client.data.scopes.includes("offline_access") && (
                <li>
                  Stay connected using refresh tokens until you disconnect this client or the grant
                  expires.
                </li>
              )}
            </ul>
            <p>You can disconnect this client from MCP access in your account.</p>
            <div className={consentStyles.actions}>
              <Button
                disabled={!hydrated || consent.isPending}
                onClick={() => consent.mutate(true)}
              >
                Approve access
              </Button>
              <Button
                variant="secondary"
                disabled={!hydrated || consent.isPending}
                onClick={() => consent.mutate(false)}
              >
                Deny
              </Button>
            </div>
          </>
        )}
        {consent.isError && (
          <FormError>This request may have expired. Reconnect from your MCP client.</FormError>
        )}
      </Panel>
    </main>
  );
}
