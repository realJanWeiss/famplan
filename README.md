# Famplan

## Development

```sh
pnpm install
```

The first time, copy the local variables and apply the D1 migration. This also adds the local demo household and accounts:

```sh
cd app
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
```

Start the application from inside `app/`:

```sh
pnpm dev
```

The local migration command creates an idempotent development household with
these accounts:

- `jan` / `jan-password`
- `lena` / `lena-password`
- `mathilda` / `mathilda-password`

Open the URL printed by Vite, usually http://localhost:5173.

## Application

The application lives under `app/` and owns the browser UI, server
functions, authentication, database access, and MCP endpoint. It uses TanStack
Start, Drizzle over D1, Better Auth cookie sessions, and TanStack Query in a
single Cloudflare Worker.

Before deployment, replace the placeholder `database_id` in
`app/wrangler.jsonc` with the real Cloudflare D1 database ID and set a
private `BETTER_AUTH_SECRET`.

After applying the production migration, create the first owner with `pnpm --dir app bootstrap:owner`.

Read the product and implementation documentation in:

- specifications.md
- docs/architecture.md
- docs/database-erd.md
- docs/implementation-plan.md

The end-to-end acceptance tests live under `e2e/`. Install their dependencies
and run them from the repository root with:

```sh
pnpm --dir e2e install --frozen-lockfile
pnpm --dir e2e test
```
