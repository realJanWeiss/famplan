# Famplan browser application

This package is the TanStack Start browser application. During the current
migration it talks to the Go application for authentication and household API
operations.

Start the Go backend from the repository root:

```sh
go run ./cmd/famplan
```

Then start this application:

```sh
pnpm install
pnpm run dev --host 127.0.0.1 --port 5173
```

The Vite development server proxies `/api` and `/mcp` to the Go backend.
