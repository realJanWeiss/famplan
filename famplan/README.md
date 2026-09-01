# Famplan browser application

This package is the TanStack Start application and Cloudflare Worker entry
point. It uses local D1 through Wrangler.

Install dependencies and initialize the local database from this directory:

```sh
pnpm install
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
```

Start the application:

```sh
pnpm dev
```

The backend is provided by TanStack Start server functions. Better Auth is
served under `/api/auth/*`, health is available at `/api/health`, and the
stateless MCP endpoint is `/mcp`.
