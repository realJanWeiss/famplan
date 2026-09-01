# Famplan

## Development

From the repository root, enter the TanStack Start application:

```sh
cd famplan
pnpm install
```

The first time, copy the local variables and apply the D1 migration:

```sh
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
```

Start the application from inside `famplan/`:

```sh
pnpm dev
```

The local app creates an idempotent development household with these
accounts:

- `jan` / `jan-password`
- `lena` / `lena-password`
- `mathilda` / `mathilda-password`

Open the URL printed by Vite, usually http://localhost:5173.

## TanStack Start application

The application lives under `famplan/` and now owns the backend as well as the
browser UI. It uses TanStack Start server functions, Drizzle over D1, Better
Auth cookie sessions, TanStack Query, and a stateless `/mcp` endpoint suitable
for a Cloudflare Worker.

Before deployment, replace the placeholder `database_id` in
`famplan/wrangler.jsonc` with the real Cloudflare D1 database ID and set a
private `BETTER_AUTH_SECRET`.

The rewrite is specified in:

- specifications.md
- docs/architecture.md
- docs/database-erd.md
- docs/implementation-plan.md
