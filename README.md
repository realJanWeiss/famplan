# Famplan

**A little less to think about.**

Plan meals, share shopping lists, and keep track of what’s at home—all in one
place for your household.

<table>
  <tr>
    <th>Today at a glance</th>
    <th>Recipes for the week</th>
    <th>Your shared shopping list</th>
  </tr>
  <tr>
    <td><img src="docs/ui/implemented/01-today-mobile.jpg" alt="Today view with planned meals and household tasks" width="220"></td>
    <td><img src="docs/ui/implemented/02-recipes-mobile.jpg" alt="Recipe browser with search and recipe cards" width="220"></td>
    <td><img src="docs/ui/implemented/07-shop-mobile.jpg" alt="Shared shopping list with checked items ready to put away" width="220"></td>
  </tr>
</table>

[Explore the full UI gallery →](docs/ui/README.md)

## One place for everyday household planning

- **Recipes and meals** — Keep recipes together and plan breakfast, lunch, and
  dinner for the week.
- **Shared shopping** — Build shopping lists, check off groceries, and put away
  what you bought.
- **At home** — Keep track of household inventory and ingredient availability.
- **Tasks** — See what needs doing alongside today’s meals.
- **MCP access** — Connect compatible AI clients to your household through the
  authenticated MCP endpoint.

The browser application and MCP endpoint run from `app/` as one Cloudflare Worker.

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

The MCP server is exposed at `/mcp`. Add this URL to your client, then sign in and approve access in the browser. Clients must support OAuth dynamic client registration (DCR). Client ID Metadata Documents (CIMD) are disabled (because this seems to not work with Cloudflare Workers).

## Verification

Run from the repository root:

```sh
pnpm test
pnpm verify:release
```

`pnpm test` runs unit and browser/MCP acceptance tests. `pnpm verify:release` also checks the production build, migrations, and Worker persistence.

## Source map

- [Routes](app/src/routes/) and [feature services and UI](app/src/features/)
- [MCP tools](app/src/server/mcp/) and [authentication](app/src/server/auth.ts)
- [Database schema](app/src/server/db/schema.ts) and [migrations](app/drizzle/migrations/)
- [Acceptance tests](e2e/tests/); unit tests live beside the code
- [Workspace commands](package.json) and [app commands](app/package.json)
