# Famplan

Household recipes, meal planning, shopping, inventory, and tasks. The browser
application and MCP endpoint run from `app/` as one Cloudflare Worker.

Code, migrations, and tests are the source of truth for behavior and contracts.

## Start locally

Run all commands below from the repository root.

```sh
pnpm install
cp app/.dev.vars.example app/.dev.vars
pnpm --dir app db:migrate:local
pnpm dev
```

Open the URL printed by Vite, usually <http://localhost:5173>, and sign in with
`jan` / `jan-password`. Other demo accounts are defined in
[seed-demo.ts](app/scripts/seed-demo.ts). If Vite uses another port, update
`BETTER_AUTH_URL` in `app/.dev.vars` to match.

## Database migrations and seeding

### Local

Apply committed migrations and seed the demo household and accounts:

```sh
pnpm --dir app db:migrate:local
```

To run migrations or seed accounts separately:

```sh
pnpm --dir app db:migrate:local:raw
pnpm --dir app seed:demo
```

With the app running, populate recipes, inventory, shopping, and other demo data:

```sh
pnpm --dir app seed:ui-demo -- --base-url http://localhost:5173
```

Adjust the base URL to match Vite. Reference screenshots are in the
[UI gallery](docs/ui/README.md).

### Remote

Authenticate with Wrangler and configure the D1 binding as described under
[Deployment](#deployment), then apply committed migrations:

```sh
pnpm --dir app exec wrangler d1 migrations apply famplan --remote
```

On a fresh remote database, initialize the first household and owner:

```sh
pnpm --dir app bootstrap:owner
```

This prompts for household details and credentials and refuses to run if any
users or households already exist. The demo seed scripts support local databases only.

## Deployment

Confirm the production D1 database ID and public HTTPS `BETTER_AUTH_URL` in
[wrangler.jsonc](app/wrangler.jsonc). Authenticate with Cloudflare:

```sh
pnpm --dir app exec wrangler login
```

On first setup, set a random secret of at least 32 characters; keep it stable
across deployments and out of Git:

```sh
pnpm --dir app exec wrangler secret put BETTER_AUTH_SECRET
```

Apply the remote migrations above and bootstrap the owner if the database is
fresh, then build and deploy the Worker:

```sh
pnpm --dir app deploy
```

Check `/api/health` at the deployed URL and sign in. Additional release checks
are in the [release checklist](docs/release-checklist.md).

## MCP clients

Open **MCP access** in Famplan and add the displayed `/mcp` server URL to your
client, then sign in and approve access in the browser. Disconnect clients from
the same page. Clients must support OAuth dynamic client registration (DCR);
Client ID Metadata Documents (CIMD) are disabled.

Use `me`, `households`, and `catalogs` to discover accessible IDs. Tool schemas
declare their required `household_id` or `catalog_id`; browser household selection
does not scope MCP calls.

## Verification

Run from the repository root:

```sh
pnpm test
pnpm verify:release
```

`pnpm test` runs unit and browser/MCP acceptance tests. `pnpm verify:release`
also checks the production build, migrations, and Worker persistence.

## Source map

- [Routes](app/src/routes/) and [feature services and UI](app/src/features/)
- [MCP tools](app/src/server/mcp/) and [authentication](app/src/server/auth.ts)
- [Database schema](app/src/server/db/schema.ts) and [migrations](app/drizzle/migrations/)
- [Acceptance tests](e2e/tests/); unit tests live beside the code
- [Workspace commands](package.json) and [app commands](app/package.json)
