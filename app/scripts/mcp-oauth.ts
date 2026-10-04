import { createHash, randomBytes } from "node:crypto";

/** Obtain a public-client token through the same PKCE + consent flow as MCP
 * clients. Used by local seeding, release verification, and acceptance tests.
 * The caller supplies an authenticated browser cookie, never a session bearer.
 */
export async function authorizeMcp(
  origin: string,
  cookie: string,
  clientName = "Famplan local tooling",
  fetcher: typeof fetch = fetch,
) {
  const fetchJson = async (path: string, init?: RequestInit) => {
    const response = await fetcher(new URL(path, origin), { redirect: "manual", ...init });
    if (!response.ok)
      throw new Error(`OAuth ${path} failed: HTTP ${response.status}: ${await response.text()}`);
    return response.json();
  };
  const resourceMetadata = await fetchJson("/.well-known/oauth-protected-resource/mcp");
  const resource = resourceMetadata.resource as string;
  const issuer = new URL(resourceMetadata.authorization_servers[0] as string);
  const metadata = await fetchJson(`/.well-known/oauth-authorization-server${issuer.pathname}`);
  const endpoint = (url: string) => new URL(new URL(url).pathname, origin).toString();
  const redirectUri = `${origin}/oauth/local-callback`;
  const client = await fetchJson(endpoint(metadata.registration_endpoint), {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: issuer.origin },
    body: JSON.stringify({
      client_name: clientName,
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none",
      application_type: "native",
      grant_types: ["authorization_code", "refresh_token"],
      scope: "mcp:tools offline_access",
    }),
  });
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(24).toString("base64url");
  const authorize = new URL(endpoint(metadata.authorization_endpoint));
  authorize.search = new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "mcp:tools offline_access",
    resource,
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  const response = await fetcher(authorize, {
    redirect: "manual",
    headers: { Cookie: cookie, Accept: "text/html" },
  });
  const location =
    response.headers.get("location") ??
    (response.ok ? ((await response.json()) as { url?: string }).url : undefined);
  if (!location)
    throw new Error(
      `OAuth authorization did not redirect: HTTP ${response.status}: ${await response.text()}`,
    );
  const consentUrl = new URL(location, origin);
  if (consentUrl.pathname !== "/oauth/consent")
    throw new Error("OAuth flow requires a signed-in account");
  const consent = await fetchJson("/api/auth/oauth2/consent", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie, Origin: issuer.origin },
    body: JSON.stringify({ accept: true, oauth_query: consentUrl.search.slice(1) }),
  });
  const callback = new URL(consent.redirect_uri ?? consent.url);
  if (
    callback.searchParams.get("state") !== state ||
    callback.searchParams.get("iss") !== issuer.toString().replace(/\/$/, "")
  ) {
    throw new Error("OAuth callback state or issuer mismatch");
  }
  const code = callback.searchParams.get("code");
  if (!code) throw new Error("OAuth consent did not return an authorization code");
  const token = await fetchJson(endpoint(metadata.token_endpoint), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: issuer.origin },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: client.client_id,
      redirect_uri: redirectUri,
      code,
      code_verifier: verifier,
      resource,
    }),
  });
  return {
    accessToken: token.access_token as string,
    refreshToken: token.refresh_token as string,
    clientId: client.client_id as string,
    resource,
    tokenEndpoint: endpoint(metadata.token_endpoint),
  };
}
