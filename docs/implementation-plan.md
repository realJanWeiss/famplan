# Famplan implementation plan

The runtime migration to TanStack Start is complete. `app/` is the only
production application, and this document tracks the product work that remains
around that runtime.

Each feature milestone includes its Drizzle schema and migration, server
service, server functions, MCP tools, browser UI, and acceptance coverage.

## Current baseline

- [x] TanStack Start Worker foundation with SSR, Wrangler/D1 configuration, and
  a health route.
- [x] Shared request context, Better Auth integration, Drizzle schema, local
  seed data, and feature-service conventions.
- [x] Units and product management through the browser and MCP, including
  normalization and archive behavior.
- [x] Recipe management through the browser and MCP, including ingredients,
  steps, reviews, and cascade deletion.
- [x] Authentication and household hardening: username/password sessions,
  secure cookies, household selection, administrative provisioning, and
  scoped MCP API-key credentials are implemented and covered by acceptance
  checks.
- [x] Remaining household workspaces: recurring todos.
- [x] MCP external-surface hardening: complete tool coverage, authentication,
  protocol errors, request limits, and observability.
- [ ] Release hardening: local migration, build, restart, persistence, SSR,
  cookie, log, and cross-feature checks are automated by
  `pnpm verify:release`; production provisioning and deployment verification
  remain. See `docs/release-checklist.md`.

## Delivery sequence

- [x] **0. Worker foundation** — Configure Cloudflare Vite/Wrangler output,
  local D1 binding, environment typing, SSR, browser routing, and a health
  server route. **Acceptance:** the local runtime renders the home page, a
  deep browser route, and a health response.

- [x] **1. Auth + household hardening** — Complete Better Auth's Drizzle
  schema and migrations, username/password sign-in, secure cookie sessions,
  household and membership handling, administrative provisioning, household
  selection, and MCP API-key support. **Acceptance:** two users can sign in,
  invalid sessions fail, each user sees only permitted households, and an
  MCP-authenticated request resolves to the same user context.

- [x] **2. Shared server foundation** — Establish the request context and D1
  database factory, Drizzle schema composition, feature-service conventions,
  input validation, and transport error mapping. **Acceptance:** protected
  server functions and MCP tools share context and reject cross-household IDs.

- [x] **3. Units + products** — Add seeded units and product CRUD, name
  normalization, default units, archive behavior, indexes, and constraints.
  **Acceptance:** products can be created through MCP, viewed/edited/archived
  in the browser, and duplicate normalized names are rejected per household.

- [x] **4. Recipes** — Add recipe CRUD, servings, products, ordered
  ingredients and steps, optional/unspecified quantities, member reviews, and
  permanent cascade behavior. **Acceptance:** browser and MCP edits agree,
  two members can review a recipe, and deletion removes its child records.

- [x] **5. Meal planning** — Add date/slot/recipe/servings CRUD, the three
  allowed slots, the one-item-per-household/date/slot constraint, and recipe
  deletion behavior. **Acceptance:** assign, edit, and remove a meal in the
  browser and MCP and verify deletion behavior.

- [x] **6. Inventory** — Add product/quantity/unit/expiry/note CRUD. **Acceptance:** add, edit, list,
  and remove inventory from both interfaces and reject products from another
  household.

- [x] **7. Shopping lists** — Add the permanent Grocery list, custom lists,
  item CRUD, check metadata, and the atomic check-plus-optional-inventory D1
  batch operation. **Acceptance:** Grocery cannot be deleted and check-only
  and check-with-inventory paths are atomic. Browser/MCP acceptance coverage
  passes against a fresh local D1 database.

- [x] **8. Todos** — Add CRUD, assignee, due date, open/completed/cancelled
  states, assigned/unassigned/all filters, undated-first ordering, and
  completion audit fields. **Acceptance:** assign, filter, complete/cancel,
  and verify ordering in the browser and MCP.

- [x] **9. Recurring todos** — Add the supported RFC 5545 subset (frequency,
  interval, weekdays, end date), next-occurrence-only materialization, skipped
  missed intervals, idempotent advancement, and an injectable household clock.
  **Acceptance:** completing/cancelling an occurrence produces only the next
  future occurrence and respects the end date.

- [x] **10. MCP and external-surface hardening** — Complete tool coverage for
  all implemented features, bearer/API-key authentication, protocol error
  mapping, Worker-compatible MCP behavior, health checks, rate and payload
  limits, and no module-memory domain state. **Acceptance:** an MCP client can
  discover and execute the complete MVP tool set against the local Worker and
  receives the same business results as the browser.

- [ ] **11. Release verification** — Run the full cross-feature acceptance
  suite against a fresh local D1 database, verify SSR/deep links, secure
  cookies, migrations, deployment configuration, logs, and production secrets.
  **Acceptance:** complete a family workflow through the browser and MCP,
  redeploy/restart the Worker, and re-verify data and authentication.

## Database and data policy

Drizzle/D1 migrations are versioned and committed with each schema change.
Every migration must be exercised against a fresh local D1 database and,
where relevant, upgraded from the previous migration. `drizzle-kit push` and
destructive resets are for disposable local exploration only; deployment uses
reviewed migrations.

The runtime uses the Wrangler-managed local D1 state under `app/.wrangler/`
during development. There is no application data file or import path outside
the D1 migration workflow.

## Completion rule

Before checking off a milestone, run the relevant unit/integration checks and
browser/MCP acceptance coverage against a fresh local D1 database. Add a unit
test only when it protects a non-trivial rule such as recurrence calculation,
tenant isolation, normalization, or atomic multi-write behavior. If a
milestone is blocked, leave it unchecked and record the blocker in the
implementation change.
