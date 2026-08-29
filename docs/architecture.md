# Application architecture

## Status

Accepted on 2026-08-25. This document describes the target structure. The
current prototype under `backend/` has not yet been migrated to it.

## Context

Famplan is deployed as one Go application with three entry points:

- an MCP endpoint under `/mcp`;
- a REST API under `/api`;
- a mobile-friendly single-page application served as static files.

The MCP tools and REST handlers must expose the same household behavior. That
behavior must not be duplicated in either transport. The application uses
SQLite and is intended to remain simple to build and operate on a Raspberry Pi.

## Decisions

### Repository and Go module

Famplan uses a single repository containing the Go application and the web
application. The repository root is also the root of the single Go module.

The deployable Go command lives at `cmd/famplan`. Its `main` package only reads
configuration, constructs the application, and starts and stops the server.
All non-public server implementation packages live under `internal`.

There is no separate reusable Go library at present. If genuinely reusable
packages emerge, they can be extracted later instead of being exposed in
advance.

### Backend organization

Business code is organized by feature rather than by technical category. The
initial feature packages are:

- `auth`
- `household`
- `product`
- `recipe`
- `inventory`
- `shopping`
- `todo`
- `mealplan`

Each feature owns its models, business rules, service operations, and the
repository interfaces required by those operations. Tests are placed next to
the packages they cover.

Feature packages must not depend on HTTP, MCP, or SQLite implementation types.
They may depend on other feature packages when the domain relationship makes
that dependency necessary, but cyclic package dependencies are not allowed.
Small shared technical helpers may be introduced under `internal` when there
is a concrete need; a general-purpose `utils` package is avoided.

### Shared service layer

REST handlers and MCP tools are thin transport adapters. They perform
transport-specific decoding, validation, authentication, and response mapping,
then call the same feature services.

Transport request and response types remain inside their transport package.
They do not become business models. Business validation and multi-step
operations, including transactions, belong in the feature service rather than
being repeated in handlers or MCP tools.

The intended dependency direction is:

```text
REST handlers ----\
                   > feature services -> repository interfaces
MCP tools --------/                         ^
                                             |
                                   SQLite implementations
```

### Persistence

SQLite connection management, migrations, and concrete repository
implementations live under `internal/sqlite`. SQLite repositories implement
interfaces defined by the feature packages.

Database migrations are versioned source files and are embedded into the Go
binary. They run through an explicit migration step during application startup.
Schema rules that protect data regardless of the caller, such as foreign keys,
uniqueness constraints, and protection of the permanent grocery list, remain
database constraints or triggers.

### Transport packages

REST-specific code lives under `internal/transport/rest`, including routing,
middleware, handlers, and REST representations. All REST routes are mounted
under `/api`.

MCP-specific code lives under `internal/transport/mcp`, including server setup,
tool registration, input schemas, and output mapping. The MCP handler is
mounted under `/mcp`.

Authentication middleware may be shared at the application level, but each
transport remains responsible for extracting its credentials and translating
authentication failures into its own protocol.

### Web application

The React application uses TanStack Router, lives under `web`, and is configured as a
client-rendered SPA. Its source is organized as follows:

- `src/routes` contains TanStack's file-based routes;
- `src/features` contains feature-specific components, hooks, and query code;
- `src/components` contains only components shared by multiple features;
- `src/api` contains the REST client, request types, and TanStack Query keys;
- `src/lib` contains narrowly scoped, non-feature-specific browser utilities.

Route files should primarily compose feature code. Substantial UI and data
access logic belongs to the corresponding feature directory.

The production web build is written to `internal/webui/dist` and embedded in
the Go binary. The `web` application is the only source of HTML; `dist` and the
temporary Go embed source are generated build artifacts and are not committed.
In development, the frontend development server may proxy `/api` and `/mcp`
to the Go server.

Production binaries must be built with `scripts/build.sh`, which runs the
frontend build, generates the temporary Go embed source, and then compiles Go.
It fails if the generated SPA entrypoint or assets are missing. Run `pnpm
install --frozen-lockfile` in `web` once before using the build script.

The Go HTTP router gives `/api` and `/mcp` precedence, serves existing static
assets, and falls back to the generated SPA shell for other browser routes.

Styling is done with CSS modules and a global CSS stylesheet. CSS variables are used for tokenized theming.

### Target folder structure

```text
famplan/
├── cmd/
│   └── famplan/
│       └── main.go
├── internal/
│   ├── app/
│   ├── auth/
│   ├── household/
│   ├── product/
│   ├── recipe/
│   ├── inventory/
│   ├── shopping/
│   ├── todo/
│   ├── mealplan/
│   ├── transport/
│   │   ├── rest/
│   │   └── mcp/
│   ├── sqlite/
│   │   ├── migrations/
│   │   └── repositories/
│   └── webui/
│       ├── embed.go
│       └── dist/
├── web/
│   ├── public/
│   └── src/
│       ├── api/
│       ├── components/
│       ├── features/
│       ├── lib/
│       └── routes/
├── docs/
├── scripts/
├── go.mod
├── go.sum
└── specifications.md
```

Directories are created when implementation requires them, not pre-populated
with empty placeholder packages.

## Consequences

- REST and MCP behavior stays consistent because both use the same services.
- Feature changes are usually localized instead of being spread across global
  `models`, `services`, and `repositories` directories.
- SQLite can be replaced or supplemented without importing database details
  into business services.
- A single production binary contains the backend and web assets, simplifying
  Raspberry Pi deployment.
- The frontend and backend still use separate toolchains, so the build process
  must build the SPA before compiling the production Go binary.
- Some mapping between transport types, business types, and database rows is
  intentional. It prevents protocol and persistence details from becoming the
  application's core model.

## Rejected alternatives

### Keep the Go module under `backend`

This preserves the prototype layout but makes the repository boundary and the
deployable application boundary differ unnecessarily. A root Go module fits a
repository containing one server command and also makes root-level build and
test commands simpler.

### Organize all code by technical layer

Top-level `models`, `services`, and `repositories` packages tend to grow into
large packages in which unrelated features change together. Technical layers
are retained only where they are true application boundaries, such as
transports and SQLite.

### Give REST and MCP separate business implementations

This would duplicate validation, authorization decisions, transactions, and
recurrence behavior and would allow the two interfaces to diverge.

### Introduce full ports-and-adapters terminology and layers

Separate `domain`, `usecases`, `ports`, and `adapters` trees would add
indirection without providing additional isolation for the current application.
Feature services and repository interfaces provide the boundaries Famplan
needs. More layers can be introduced if the implementation demonstrates a
specific need.

## Deferred decisions

- HTTP router and middleware libraries
- migration and SQL query tooling
- whether the REST contract is maintained as OpenAPI and whether clients are
  generated from it
- exact frontend testing libraries
- production build and service-management scripts
