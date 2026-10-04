# Famplan application architecture

## Status

Current architecture as of 2026-10-04. The runtime migration to TanStack Start
is complete, and this document describes the application that owns Famplan.

## Context

Famplan is a full-stack TanStack Start application running as a Cloudflare
Worker. It serves the browser UI, server functions, Better Auth, and MCP from a
single runtime.

The application has two public surfaces:

- the browser application, rendered and served by TanStack Start;
- the MCP endpoint for assistants and other external clients.

Both surfaces must use the same feature behavior, catalog and household authorization, and
database operations. The browser must not become a second implementation of
business rules merely because it is rendered by React.

## Runtime shape

The Worker is stateless between requests. Durable domain state lives in D1;
authentication sessions are also persisted through Better Auth's Drizzle
adapter. OAuth signing keys, client registrations, consent, and refresh tokens
are persisted in the same D1 schema. MCP protocol session behavior must use a
Cloudflare-compatible implementation; it must not rely on process memory for
domain or authentication state.

## Decisions

### Application boundary and repository layout

The application root is app/. The repository root holds the product
specification and design documentation; app/ is the only production
application source.

### TanStack Start and rendering

TanStack Start is the application framework and TanStack Router remains the
routing contract. File-based routes define browser pages and server routes.
The application uses full-document SSR where useful, followed by normal
client-side navigation and hydration.

The React Compiler, TanStack Form, TanStack Query, TanStack Store, and MCP
integrations are part of the application stack. Each is used only where its
responsibility is clear:

- Router and route loaders own navigation and route-level data dependencies.
- Server functions own browser-to-server reads and writes.
- Form owns user input and mutation state.
- Query owns cacheable asynchronous data and invalidation.
- Store owns small, client-only state that should not be persisted in D1.
- MCP owns the external assistant protocol and tool registration.

### Browser workflow composition

The browser shell groups routes into Today, Meals, Shop, and At home while
keeping household maintenance reachable from the household menu. Routes and
feature components render content-first lists; contextual editors use the
shared Base UI dialog-backed bottom sheet. The sheet provides the modal
backdrop, focus trap, Escape handling, a scrollable body, sticky actions, and a
Browser Back blocker for only the topmost open sheet.

TanStack Query holds server-owned lists and invalidates them after mutations.
Form drafts remain component state until one explicit commit, which prevents
steppers and transient field changes from issuing partial writes. Route search
parameters preserve durable context when another workflow links to a specific
object, such as `/app/inventory?item=<id>` from a transfer receipt.

### Server functions, server routes, and feature services

Server functions are the default boundary for browser data access. A server
function must validate its input, establish or receive the authenticated
request context, call a feature service, and return a serializable result.

Server routes are reserved for callers that need an HTTP endpoint independent
of the Start application. The initial routes are:

- Better Auth's handler route;
- POST /api/users for administrator-only account provisioning;
- /mcp for the MCP transport;
- a minimal health route for deployment probes;
- any explicitly approved future integration endpoint.

There is no general REST handler layer in this architecture. If a public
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
feature service owns business validation, catalog or household scoping, and multi-step
operations; route files and MCP tools do not duplicate those rules.

Cross-feature workflows call narrowly scoped services. Recipe availability
uses the shared unit-dimension helper and inventory service. Grocery review owns
its snapshot token and structured uncertainty decisions. Shopping put-away owns
the D1 batch that validates source revisions, writes immutable receipts, and
creates inventory. Inventory's Buy again action calls shopping services rather
than inserting shopping rows independently.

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

Authentication resolves the user independently of household membership. The
browser uses one selected household; products and recipes aggregate all linked
collections. Creating a household creates its collection automatically. New
items use the household's default editable collection; existing items resolve
their original collection under the explicit household scope. Sharing settings
grant another household view or edit access. Direct account permissions and
household link permissions combine using the strongest role. See
[household sharing](shared-catalogs.md) for the ownership model.

Only the household selection cookie affects the browser working context; legacy
catalog cookies are ignored. MCP tools continue to require explicit `catalog_id`
or `household_id` arguments, checked against the authenticated user's permissions
on each call. Discovery tools require no scope. MCP ignores browser selections.
Browser requests use secure cookies and same-origin protections. MCP requires
OAuth access tokens issued by Better Auth's MCP provider through authorization
code + S256 PKCE. Tokens are bound to `/mcp` and require `mcp:tools`. The route
verifies the provider's local JWKS, issuer, audience, expiry, and DPoP binding,
then loads the active user and current memberships. Browser cookies, session
bearers, and manual API keys cannot authenticate MCP requests. Consent is checked
on every call so disconnecting a client blocks existing JWTs immediately and
revokes its refresh tokens. Credentials never enter feature request objects.
See [MCP OAuth setup](mcp-oauth.md) for discovery, deployment, and client setup.

### Persistence and Drizzle/D1

Drizzle is the only application data-access abstraction. The schema is defined
in TypeScript and generated SQL migrations are committed with the application.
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

Inventory and shopping-list rows carry integer revisions. Browser writes send
the revision they read and services include it in the update predicate. A zero
row result is a conflict, so the client can retain its draft while refreshing
the current server value. Timestamps remain audit data and are not used as the
sole concurrency token.

Shopping transfer receipts are immutable operation records. Database triggers
validate the checked source item and revision, create the inventory row, bind
its ID to the receipt, and advance the source revision in the same D1 batch.
Grocery-plan applications likewise persist a household-and-preview-token
receipt with the structured decisions before additions are considered
complete.

### Limited offline shopping behavior

The first offline boundary is intentionally narrow: the browser stores a
household-and-user-scoped shopping snapshot plus the final desired checked state
for affected items. Reconnect sends absolute states with revision and identity
guards. Product edits, item edits, grocery review, and put-away stay online-only.
Sign-out and household changes clear or isolate cached state so one household's
queue cannot be replayed into another.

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
mechanism. Additional metrics or tracing are deferred until the product has a
working end-to-end baseline.

Client modules must not import D1, Drizzle, Better Auth server configuration,
Worker bindings, or other server-only modules. Server-only modules should be
kept under src/server/ or behind feature files that expose a server-function
boundary rather than leaking database clients into browser bundles. New
feature areas should follow the existing `features/<area>/` pattern.

## Consequences

- One Worker owns the browser experience, server functions, auth routes, and
  MCP, with no separate backend/static-asset build boundary.
- Browser and MCP behavior can share feature services without maintaining a
  REST transport solely for the SPA.
- Better Auth removes custom password and JWT maintenance, but its generated
  schema and migration lifecycle become part of the application.
- D1 keeps the relational SQLite model but requires explicit migration,
  binding, and batch-operation discipline.
- SSR improves the initial document path and keeps server data access close to
  the route, while requiring careful separation of server-only and client
  modules.
- Cloudflare deployment is simpler than operating a separate local service,
  but local filesystem assumptions and in-process state are no longer
  available.

## Rejected alternatives

### Keep a separate backend

This would preserve a split between a separately deployed backend and browser
application and would not achieve the Cloudflare Workers deployment model.

### Keep the Vite SPA and add a separate Worker API

That would retain a client-only data-access layer and recreate the boundary the
single-runtime design avoids. TanStack Start provides the SSR, server
functions, and server routes needed by this product in one application.

### Keep a general REST API as the browser contract

The browser is same-origin and can use typed server functions. A REST API is
still possible for an external integration, but maintaining one solely for the
browser adds duplicate request/response types and an extra transport layer.

### Use Better Auth for browser sessions and MCP OAuth

Browser sessions and OAuth grants share Better Auth's user database. The MCP
plugin owns registration, PKCE, consent, token issuance, refresh, and discovery;
CIMD discovers metadata-based clients, with DCR enabled for older clients. Signing
keys and OAuth records persist in D1. The existing MCP SDK v1 transport remains
independent of authentication. Retired API-key records remain for audit history,
but issuance and all manual bearer authentication have been removed.

### Keep file-backed SQLite in the Worker

Cloudflare Workers do not provide the local filesystem and process model on
which the current database setup depends. D1 is the selected SQLite-compatible
Cloudflare persistence layer.

### Put domain state in Workers KV or module memory

Famplan requires relational queries, constraints, and atomic multi-row writes.
D1 is a better fit; KV and module memory are not the source of truth.

## Deferred decisions

- The final public URL and custom domain for the Worker.
- Whether the MCP transport needs a Durable Object for protocol sessions after
  the current transport behavior is validated in deployment.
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

For visual QA only, `app/scripts/seed-ui-demo.ts` populates an idempotent
scenario by calling the local MCP endpoint. It rejects non-local and HTTPS base
URLs and leaves the default database seed unchanged.
