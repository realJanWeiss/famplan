# Famplan

Famplan is a household planning application for recipes, meals, shopping,
inventory, and tasks. Households can share recipes and products through simple
Sharing settings. The browser application and MCP endpoint run from the
TanStack Start app in `app/` as a single Cloudflare Worker.

## Quick start

```sh
pnpm install
cp app/.dev.vars.example app/.dev.vars
pnpm --dir app db:migrate:local
pnpm dev
```

The local migration creates a demo household with these accounts:

- `jan` / `jan-password`
- `lena` / `lena-password`
- `mathilda` / `mathilda-password`

Open the URL printed by Vite, usually <http://localhost:5173>.

To load the populated data used by the UI screenshots, start the app and run
this in a second terminal:

```sh
pnpm --filter app seed:ui-demo -- --base-url http://localhost:5173
```

If a local database was created before the current schema, reset the disposable
local D1 state before migrating:

```sh
mv app/.wrangler/state/v3/d1 /tmp/famplan-d1-backup
pnpm --dir app db:migrate:local
```

The move keeps a backup of the old local database. Choose another backup path
if `/tmp/famplan-d1-backup` already exists.

## MCP clients

Open **MCP access** in Famplan and add the displayed `/mcp` server URL to your
client. The client discovers OAuth automatically; sign in and approve its access
in the browser. Disconnect clients from the same page. Manual authorization
headers and API keys have been replaced by OAuth.

See [MCP OAuth setup](docs/mcp-oauth.md), including the database migration and
dynamic client registration requirements.

## Verification

Run the unit and end-to-end suites from the repository root:

```sh
pnpm test
```

Run the full local release gate with `pnpm verify:release`.

## Documentation

- [Product and system specification](specifications.md)
- [Application architecture](docs/architecture.md)
- [Database ERD](docs/database-erd.md)
- [Release checklist](docs/release-checklist.md)
- [Current UI](docs/ui/README.md)

See [household sharing and the MCP ownership model](docs/shared-catalogs.md).
