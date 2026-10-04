# MCP OAuth

Add the URL shown in Famplan's **MCP access** page to your MCP client. The client
opens a browser for Famplan sign-in and consent, then manages access tokens and
refresh automatically. Approve only clients you intend to connect. Connected
clients can read and change data using Famplan tools within your current household
and collection permissions. Accounts without households can also authorize clients.

## Deploying the change

Apply the new D1 migration before deploying the Worker:

```sh
pnpm --dir app exec wrangler d1 migrations apply famplan --remote
pnpm --filter app deploy
```

For local development use `pnpm --dir app db:migrate:local`. Set
`BETTER_AUTH_URL` to the public origin clients use (HTTPS in production; localhost
or loopback HTTP locally), and retain a stable `BETTER_AUTH_SECRET`. Existing
browser sessions remain valid. Old API keys are marked revoked and preserved as
historical records; issuance and manual bearer authentication are removed.
Existing MCP clients must reconnect with OAuth.

## OAuth contract

- `/mcp` requires an access token with audience `<BETTER_AUTH_URL>/mcp` and scope
  `mcp:tools`. Browser cookies, raw session tokens, and old `fp_` keys are rejected.
- The 401 `WWW-Authenticate` challenge points to
  `/.well-known/oauth-protected-resource/mcp`; its root alias is also served.
- The issuer is `<BETTER_AUTH_URL>/api/auth`. Authorization-server metadata is
  available at `/.well-known/oauth-authorization-server/api/auth` and at the
  issuer's `/.well-known/oauth-authorization-server` alias.
- Better Auth provides `/api/auth/oauth2/authorize`, `/oauth2/token`,
  `/oauth2/register`, and `/jwks` under the auth base path. Public clients use
  authorization code + S256 PKCE. `offline_access` enables rotating refresh tokens.
- Access tokens expire after 15 minutes. Signing keys and OAuth clients, resources,
  consent, refresh records, and DPoP replay reservations persist in D1.
- The MCP boundary uses Better Auth's JWT verifier and DPoP binding primitives with
  local JWKS so verification does not require the Worker to fetch itself.
- Every request checks the current account, client, consent, and memberships.
  Access tokens carry `famplan_grant_id`, which must match the current consent ID.
  **Disconnect** removes consent, invalidates pending authorization codes, and
  revokes refresh tokens and their retry caches. Existing access tokens stop
  working immediately and stay invalid after reconnecting, even within the same
  second. Household administrators cannot disconnect another account's clients.
  Tokens issued before the grant-ID claim was added must be refreshed (or the
  client reconnected); browser sessions remain valid.
- OAuth resource policy and client administration are not available to ordinary
  users. Public registration is rate limited to six requests per minute per IP.
  Authorization requests are limited to thirty and token requests to twenty per
  minute per IP. The test harness raises these using
  `AUTH_OAUTH_REGISTRATION_RATE_LIMIT_MAX`, `AUTH_OAUTH_AUTHORIZATION_RATE_LIMIT_MAX`,
  and `AUTH_OAUTH_TOKEN_RATE_LIMIT_MAX` in its disposable environment, alongside
  the existing test login rate setting.

OAuth access tokens still travel in `Authorization: Bearer ...` (or `DPoP` for
bound tokens). Clients obtain and manage those tokens through OAuth; users no
longer configure a static header.

## MCP SDK and CIMD

OAuth does not depend on the server transport package. The application keeps
`@modelcontextprotocol/sdk` v1 and its Worker-compatible stateless Streamable HTTP
transport. Better Auth's documentation uses the newer split SDK v2 package,
`@modelcontextprotocol/server`; migrating protocol versions is a separate change.

`@better-auth/cimd` supports client IDs that are HTTPS metadata URLs. Its MCP
metadata profile validates the draft-00 fields. Dynamic registration remains
explicitly enabled for clients that use the older registration flow.

The Worker-specific metadata transport resolves A and AAAA records once using
Cloudflare DNS over HTTPS, rejects special-use addresses, and pins an approved IP
on a TLS socket while preserving the original hostname for certificate validation
and the HTTP Host header. It refuses redirects and limits responses to 64 KiB and
requests to ten seconds. The transport also handles discovery-owned JWKS resources.
The bundled Node CIMD transport cannot be used in Workers: `node:https` ignores
`lookup` and `createConnection`, and `node:dns.lookup` is unsupported.

Cloudflare blocks outbound TCP sockets to Cloudflare IP ranges. CIMD metadata
hosted behind Cloudflare may therefore be unreachable through this transport;
those clients must use DCR or a deployment with a secure metadata-fetch service.
The transport fails closed instead of falling back to an unpinned fetch. Local
unit tests cover DNS pinning and response handling with mocked sockets; production
reachability and actual external-client connections require a deployment smoke test.

References: [Better Auth MCP](https://better-auth.com/docs/plugins/mcp),
[Better Auth CIMD](https://better-auth.com/docs/plugins/cimd),
[Cloudflare HTTP compatibility](https://developers.cloudflare.com/workers/runtime-apis/nodejs/http/),
[Cloudflare TCP socket restrictions](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/).
