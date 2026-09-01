# Famplan

## Development

Install frontend dependencies once:

```sh
pnpm --dir web install --frozen-lockfile
```

Start the backend:

```sh
go run ./cmd/famplan
```

Set `FAMPLAN_JWT_SECRET` to a private, stable secret for deployments. If it is
not set, local development uses a built-in development secret.

On startup, the app creates an idempotent development household with these
accounts:

- `jan` / `jan-password`
- `lena` / `lena-password`
- `mathilda` / `mathilda-password`

In another terminal, start the frontend:

```sh
pnpm --dir web run dev
```

Open the URL printed by Vite, usually http://localhost:5173.

## Build

Build the self-contained application binary:

```sh
./scripts/build.sh
```

The binary is written to `bin/famplan`.

## Rewrite

Famplan is being rewritten as a full-stack TanStack Start application for
Cloudflare Workers. The target application lives under famplan/ and uses
Better Auth, Drizzle, Cloudflare D1, TanStack Router, and an MCP server route.

The rewrite is specified in:

- specifications.md
- docs/architecture.md
- docs/database-erd.md
- docs/implementation-plan.md

## Rewrite development

Once the scaffold source is checked in under famplan/, use its package scripts:

~~~sh
pnpm --dir famplan install
pnpm --dir famplan run dev
~~~

Use Wrangler for the local Cloudflare-compatible runtime and D1 database. The
scaffold-owned scripts are the source of truth for build, type generation, test,
and deployment commands.

## Legacy implementation

The current Go application and Vite/React SPA remain in the repository only as
a behavioral reference while the rewrite is in progress. They use a local
SQLite database, a custom REST API, JWT authentication, and an embedded SPA;
none of those are part of the target Cloudflare deployment.
