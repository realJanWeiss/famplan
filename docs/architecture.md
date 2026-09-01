# Famplan application architecture

## Status

Accepted for the rewrite on 2026-09-01. This document describes the target
TanStack Start application. The Go application in the repository is the legacy
implementation and remains available only while the rewrite is in progress.

## Context

Famplan currently combines a Go HTTP application, a Vite/React SPA, a custom
REST API, a Go MCP handler, and file-backed SQLite. The target deployment is a
single full-stack TanStack Start application running as a Cloudflare Worker.

The application has two public surfaces:

- the browser application, rendered and served by TanStack Start;
- the MCP endpoint for assistants and other external clients.

Both surfaces must use the same feature behavior, household authorization, and
database operations. The browser must not become a second implementation of
business rules merely because it is rendered by React.

## Runtime shape

The Worker is stateless between requests. Durable domain state lives in D1;
authentication sessions and API-key records are also persisted through Better
Auth's Drizzle adapter. MCP protocol session behavior must use a
Cloudflare-compatible implementation; it must not rely on process memory for
domain or authentication state.

## Decisions

### Application boundary and repository layout

The new application root is famplan/. The repository root continues to hold
the documentation and the legacy Go application until the cutover is complete.
The Go directories (cmd/, internal/, and go.mod) and the old SPA directory
(web/) are not imported by the new application.

When the rewrite is complete, famplan/ is the only production application
source. The legacy implementation may then be archived or removed in a
separate, explicit cleanup change.

### TanStack Start and rendering

TanStack Start is the application framework and TanStack Router remains the
routing contract. File-based routes define browser pages and server routes.
The application uses full-document SSR where useful, followed by normal
client-side navigation and hydration. It is not designed as a Go-embedded SPA.

The React Compiler, TanStack Form, TanStack Query, TanStack Store, and MCP
add-ons selected during scaffolding are part of the target stack. Each is used
only where its responsibility is clear:

- Router and route loaders own navigation and route-level data dependencies.
- Server functions own browser-to-server reads and writes.
- Form owns user input and mutation state.
- Query owns cacheable asynchronous data and invalidation.
- Store owns small, client-only state that should not be persisted in D1.
- MCP owns the external assistant protocol and tool registration.

### Server functions, server routes, and feature services

Server functions are the default boundary for browser data access. A server
function must validate its input, establish or receive the authenticated
request context, call a feature service, and return a serializable result.

Server routes are reserved for callers that need an HTTP endpoint independent
of the Start application. The initial routes are:

- Better Auth's handler route;
- /mcp for the MCP transport;
- a minimal health route for deployment probes;
- any explicitly approved future integration endpoint.

There is no general REST handler layer in the target architecture. If a public
HTTP API is later required, its handlers must remain thin adapters over the
same feature services used by server functions and MCP.

Route beforeLoad checks may redirect an unauthenticated browser user, but
they are not the security boundary. Every server function and external route
that accesses private data performs its own authentication and authorization
check.

### Feature-oriented organization

Business behavior is organized by feature rather than by global technical
layers. The initial features are:

- auth and household context;
- household;
- product and units;
- recipe;
- inventory;
- shopping;
- todo and recurrence;
- meal-plan;
- MCP integration.

Each feature may contain its domain types, validators, application services,
server functions, and UI components. Database queries remain server-only. A
feature service owns business validation, household scoping, and multi-step
operations; route files and MCP tools do not duplicate those rules.

Feature modules may depend on shared auth/context and database abstractions,
but a feature must not import another feature's route implementation or UI
component merely to reuse business behavior. Cross-feature business
dependencies use a service or narrowly scoped domain module and must not form
cycles.

### Authentication and request context

Better Auth is the sole account and session authority. It is configured with
the Drizzle adapter and the username/password capability required by the
product. Better Auth's generated tables are part of the same D1 database and
are migrated with the application schema.

The server request context contains the authenticated Better Auth user, the
selected household membership, and the request-scoped database handle. A
request may select only a household to which the user belongs. Services accept
the resolved household scope explicitly and never infer it from client input
alone.

Browser requests use secure cookies and same-origin protections. MCP requests
use a bearer-capable Better Auth API key associated with a user. The MCP
adapter resolves that credential into the same principal and membership
context as a browser request. Passwords, cookies, and API keys never enter
feature request objects or returned models.

### Persistence and Drizzle/D1

Drizzle is the only application data-access abstraction. The schema is defined
in TypeScript and generated SQL migrations are committed under the new app.
Better Auth's schema is included in the generated/mapped Drizzle schema rather
than being maintained as an unrelated SQL database.

Production uses a Cloudflare D1 binding. Local development and tests use a
Wrangler-managed local D1 database or an in-memory test substitute behind the
same narrow database factory. The application does not open a filesystem
SQLite database in the Worker.

D1 does not provide a long-lived interactive transaction object. A service
operation that needs atomicity builds one D1 batch, checks every result, and
maps failures to a domain error. The shopping check plus optional inventory
creation is the first required example. Read-after-write behavior must account
for D1 query boundaries and should return the committed result from the same
operation where practical.

Foreign keys, uniqueness, status checks, indexes, and the permanent grocery
list protection belong in the D1 schema. Cross-row tenant checks that cannot be
expressed by a simple constraint remain mandatory service checks.

### MCP integration

MCP is exposed as a Worker-compatible HTTP server route at /mcp. Tool handlers
are protocol adapters: they validate tool input, resolve the caller, call
feature services, and map results to MCP output. They do not call the browser's
server functions over HTTP and do not contain a parallel repository
implementation.

The MCP implementation must be compatible with Worker request lifetimes. Any
protocol session state must be externalized or avoided; it must not be stored
in module-level mutable memory. D1 stores Famplan data, while a Durable Object
is introduced only if the selected MCP transport requires stateful session
coordination.

### Validation, errors, and observability

Inputs are validated at the server boundary and normalized in the feature
service. Domain errors are mapped separately for browser/server-function,
server-route, and MCP responses. Error responses must not leak implementation
details or secrets.

The Worker logs request and operation identifiers, feature, and outcome without
logging passwords, cookies, authorization headers, or full household data.
Cloudflare logs and deployment health checks are the initial observability
mechanism. Additional metrics or tracing are deferred until the rewrite has a
working end-to-end baseline.

### Target folder structure

The exact generated filenames may vary with the scaffold version, but the
responsibilities should remain recognizable:

    famplan/
    ├── src/
    │   ├── routes/                 # TanStack file routes and server routes
    │   │   ├── __root.tsx
    │   │   ├── index.tsx
    │   │   ├── app/                # authenticated browser area
    │   │   └── api/                # auth, health, MCP, approved HTTP routes
    │   ├── features/
    │   │   ├── auth/
    │   │   ├── household/
    │   │   ├── products/
    │   │   ├── recipes/
    │   │   ├── inventory/
    │   │   ├── shopping/
    │   │   ├── todos/
    │   │   ├── meal-plan/
    │   │   └── mcp/
    │   ├── server/
    │   │   ├── auth.ts             # Better Auth configuration
    │   │   ├── context.ts           # request/user/household context
    │   │   ├── db/
    │   │   │   ├── client.ts
    │   │   │   ├── schema.ts
    │   │   │   └── seed.ts
    │   │   └── services/            # shared application-service composition
    │   ├── components/              # UI shared by multiple features
    │   ├── lib/                     # narrowly scoped shared utilities
    │   ├── router.tsx
    │   ├── start.ts
    │   └── server.ts
    ├── drizzle/
    │   └── migrations/
    ├── public/
    ├── tests/
    ├── package.json
    ├── vite.config.ts
    ├── wrangler.jsonc
    └── worker-configuration.d.ts

Client modules must not import D1, Drizzle, Better Auth server configuration,
Worker bindings, or other server-only modules. Server-only modules should be
kept under src/server/ or in feature files that expose a server-function
boundary rather than leaking database clients into browser bundles.

## Consequences

- One Worker owns the browser experience, server functions, auth routes, and
  MCP, which removes the Go/static-asset build boundary.
- Browser and MCP behavior can share feature services without maintaining a
  REST transport solely for the SPA.
- Better Auth removes custom password and JWT maintenance, but its generated
  schema and migration lifecycle become part of the application.
- D1 keeps the relational SQLite model but requires explicit migration,
  binding, and batch-operation discipline.
- SSR improves the initial document path and keeps server data access close to
  the route, while requiring careful separation of server-only and client
  modules.
- Cloudflare deployment is simpler than operating a Raspberry Pi binary, but
  local filesystem assumptions and in-process state are no longer available.
- Existing Go/SQLite data is not automatically usable by D1. If it must be
  preserved, the rewrite needs an explicit export, transform, and import step.

## Rejected alternatives

### Keep Go as the production backend

This would preserve the current split between a Go server and a separately
deployed browser application and would not achieve the Cloudflare Workers
target.

### Keep the Vite SPA and add a separate Worker API

That would retain a client-only data-access layer and recreate the boundary the
rewrite is intended to remove. TanStack Start provides the SSR, server
functions, and server routes needed by this product in one application.

### Keep a general REST API as the browser contract

The browser is same-origin and can use typed server functions. A REST API is
still possible for an external integration, but maintaining one solely for the
browser adds duplicate request/response types and an extra transport layer.

### Keep custom JWT authentication

The existing JWT implementation is replaced by Better Auth's persisted
sessions and API-key support so browser and MCP credentials share one authority
and can be revoked or expired without maintaining custom token code.

### Keep file-backed SQLite in the Worker

Cloudflare Workers do not provide the local filesystem and process model on
which the current database setup depends. D1 is the selected SQLite-compatible
Cloudflare persistence layer.

### Put domain state in Workers KV or module memory

Famplan requires relational queries, constraints, and atomic multi-row writes.
D1 is a better fit; KV and module memory are not the source of truth.

## Deferred decisions

- Whether to preserve existing famplan.db data and the exact one-time import
  process.
- The final public URL and custom domain for the Worker.
- Whether MCP API keys are user-created in a settings screen or provisioned
  administratively for the MVP.
- Whether the MCP transport needs a Durable Object for protocol sessions after
  the scaffold's generated implementation is inspected.
- Whether to expose a versioned public REST/OpenAPI contract for non-MCP
  integrations.
- Exact frontend testing and visual-regression tooling beyond the existing
  Playwright acceptance approach.
- Scheduled/background execution for future recurrence maintenance; the MVP
  advances recurring todos when an occurrence is completed or cancelled.

## References

- [TanStack Start Cloudflare hosting](https://tanstack.com/start/latest/docs/framework/react/guide/hosting)
- [TanStack Start server functions](https://tanstack.com/start/latest/docs/framework/react/guide/server-functions)
- [Better Auth Drizzle adapter](https://better-auth.com/docs/adapters/drizzle)
- [Better Auth username plugin](https://better-auth.com/docs/plugins/username)
- [Drizzle and Cloudflare D1](https://orm.drizzle.team/docs/sqlite/connect-cloudflare-d1)
- [Cloudflare D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)
