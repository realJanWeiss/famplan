# Famplan

## Development

Install TanStack Start dependencies once:

```sh
pnpm --dir famplan install --frozen-lockfile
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

In another terminal, start TanStack Start:

```sh
pnpm --dir famplan run dev --host 127.0.0.1 --port 5173
```

Open the URL printed by Vite, usually http://localhost:5173.

## Build

Build the Go backend binary:

```sh
./scripts/build.sh
```

The binary is written to `bin/famplan`.

## TanStack Start application

The browser application lives under famplan/ and uses TanStack Start,
TanStack Router, TanStack Query, and the Go application as its backend during
this migration. The Go process serves the REST and MCP backend only; it no
longer embeds or serves the frontend.

The rewrite is specified in:

- specifications.md
- docs/architecture.md
- docs/database-erd.md
- docs/implementation-plan.md

The legacy web/ source remains as a behavioral reference while the feature
rewrite continues, but it is no longer used by the Go runtime or e2e tests.
