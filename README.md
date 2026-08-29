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
