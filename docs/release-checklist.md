# Release checklist

Run the automated local release gate from the repository root:

```sh
pnpm verify:release
```

It runs the complete browser/MCP acceptance suite against a disposable D1
database, builds the production Worker, reapplies the committed migrations to
a second fresh database, checks the migrated schema, exercises an SSR deep link,
writes data through MCP, restarts the Worker, verifies the session and data,
checks structured MCP logs, and confirms that production-mode auth cookies are
`Secure`, `HttpOnly`, and `SameSite=Lax`.

Before the first production deployment:

- Replace the placeholder D1 `database_id` in `app/wrangler.jsonc` with the
  production database ID. The deployment command refuses to continue while
  the placeholder remains.
- Set `BETTER_AUTH_URL` to the public HTTPS origin as a Worker variable.
- Set a random `BETTER_AUTH_SECRET` of at least 32 characters with
  `wrangler secret put BETTER_AUTH_SECRET`. Never commit it.
- Add any additional HTTPS origins to `BETTER_AUTH_TRUSTED_ORIGINS` only when
  the browser UI genuinely uses them.
- Apply reviewed migrations with
  `wrangler d1 migrations apply famplan --remote` before deploying.
- On a fresh production database, create the first owner with
  `pnpm --dir app bootstrap:owner` after applying migrations and before the
  first sign-in.
- Deploy with `pnpm --dir app deploy`, then check `/api/health` and sign in.
- Complete one family workflow in the browser and through an API-key-authenticated
  MCP client. Restart or redeploy the Worker and verify the session and data.
- Confirm `mcp_request` entries are present in Cloudflare logs and contain the
  same request ID returned in the `x-request-id` response header.

Do not check off release verification in the implementation plan until this
production section has been completed against the deployed Worker.
