# Famplan application

This package is the TanStack Start application and Cloudflare Worker entry point. It serves the browser UI, server functions, Better Auth, and MCP from a single runtime. Local development uses D1 through Wrangler.

Install dependencies and initialize the local database from this directory. The local migration command also adds the demo household and accounts:

```sh
pnpm install
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
```

Start the application:

```sh
pnpm dev
```

Better Auth is served under `/api/auth/*`, health is available at `/api/health`, and the stateless MCP endpoint is `/mcp`. Browser data access uses TanStack Start server functions backed by the feature services.

Password accounts are provisioned with `POST /api/users`, which requires an authenticated owner or administrator and creates the account in the selected household. Household administration and scoped MCP API-key management remain available through authenticated MCP tools. API-key secrets are shown only in the creation response; production deployments must set `BETTER_AUTH_URL` to an HTTPS origin and provide a strong `BETTER_AUTH_SECRET`.

After applying the production migrations, create the first owner from an interactive terminal with `pnpm bootstrap:owner`. The command is remote-only, refuses to run against a non-empty database, and never exposes a bootstrap HTTP endpoint. Once the owner signs in, additional family accounts can be provisioned through the administrator-only account workflow.

MCP requests have a 256 KiB payload limit and a D1-backed limit of 60 requests per credential per minute. Deployments can override the rate with the `MCP_RATE_LIMIT_MAX` and `MCP_RATE_LIMIT_WINDOW_SECONDS` Worker variables. Responses include a request ID and rate-limit headers; the same request ID is included in the structured `mcp_request` Worker log entry.

Build the Worker bundle with `pnpm build`. Deploy it with `pnpm deploy` after configuring the D1 database ID and Worker secrets in Wrangler.

Run the local release gate from the repository root with `pnpm verify:release`. The production-only deployment and secret checks are listed in `docs/release-checklist.md`.
