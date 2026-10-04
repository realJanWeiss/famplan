# Release checklist

Run the local release gate from the repository root:

```sh
pnpm verify:release
```

The additional Worker checks are defined in
[verify-release.mjs](../app/scripts/verify-release.mjs).

## First deployment setup

- Confirm the D1 database ID and public HTTPS `BETTER_AUTH_URL` in
  [wrangler.jsonc](../app/wrangler.jsonc).
- Set a random secret of at least 32 characters with
  `pnpm --dir app exec wrangler secret put BETTER_AUTH_SECRET`. Keep it stable
  across deployments and out of Git.
- If the UI uses additional HTTPS origins, configure them in
  `BETTER_AUTH_TRUSTED_ORIGINS` as a comma-separated list.

## Deploy

Apply reviewed migrations before deploying the Worker:

```sh
pnpm --dir app exec wrangler d1 migrations apply famplan --remote
```

On an empty production database, run `pnpm --dir app bootstrap:owner` once
after migrations to create the first household and owner.

```sh
pnpm --dir app deploy
```

Check `/api/health`, sign in, and complete a browser workflow. Connect an MCP
client and check consent, refresh, and disconnect. Confirm `mcp_request` logs
contain the request ID from the `x-request-id` response header.
