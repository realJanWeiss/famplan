# Famplan TanStack Start rewrite plan

Read specifications.md, docs/architecture.md, and docs/database-erd.md before
executing a step. Execute the first unchecked item only. Each feature step
includes its Drizzle schema/migration, server service, server functions, MCP
tools, browser UI, and acceptance tests.

The rewrite target is the application under famplan/. The completed Go steps
in the legacy implementation are useful behavioral references, but they do
not count as completed rewrite steps.

## Rewrite sequence

- [ ] **0. Worker foundation** — Verify the generated TanStack Start scaffold;
  configure Cloudflare Vite/Wrangler output, local D1 binding, environment
  typing, SSR, browser routing, and a health server route. Confirm a deployable
  Worker serves the Start app. **Acceptance:** local Wrangler/Start runtime
  renders the home page, a deep browser route, and health response.

- [ ] **1. Auth + household context** — Add Better Auth's Drizzle schema and
  migrations, username/password sign-in, secure cookie sessions, household
  and membership tables, initial administrative seed, household selection, and
  server-side authorization middleware. Add Better Auth API-key support for
  MCP credentials. **Acceptance:** two users can sign in, invalid sessions
  fail, each user sees only permitted households, and an MCP-authenticated
  request resolves to the same user context.

- [ ] **2. Shared server foundation** — Create the request context and D1
  database factory, Drizzle schema composition, feature-service conventions,
  input validation, domain error mapping, UTC/timezone helpers, D1 batch helper,
  and test fixtures. **Acceptance:** a protected server function and MCP tool
  share context, reject cross-household IDs, and return stable errors.

- [ ] **3. Units + products** — Add seeded units and product CRUD, name
  normalization, default units, archive behavior, indexes, and constraints.
  **Acceptance:** create through MCP, view/edit/archive in the browser, and
  reject normalized duplicates within a household.

- [ ] **4. Recipes** — Add recipe CRUD, servings, products, ordered
  ingredients and steps, optional/unspecified quantities, member reviews, and
  permanent cascade behavior. **Acceptance:** two members review a recipe;
  browser and MCP edits agree; deleting a recipe removes its ingredients,
  steps, reviews, and meal-plan references when those exist.

- [ ] **5. Meal planning** — Add date/slot/recipe/servings CRUD, the three
  allowed slots, the one-item-per-household/date/slot constraint, and recipe
  deletion behavior. **Acceptance:** assign, edit, and remove a meal in the
  browser and MCP; cross-check the result and deletion cascade.

- [ ] **6. Inventory** — Add product/quantity/unit/expiry/note CRUD and the
  optional shopping-item source relationship. **Acceptance:** add, edit, list,
  and remove inventory from both interfaces and reject products from another
  household.

- [ ] **7. Shopping lists** — Add the permanent Grocery list, custom lists,
  item CRUD, check metadata, and the atomic check-plus-optional-inventory D1
  batch operation. **Acceptance:** Grocery cannot be deleted; check-only and
  check-with-inventory paths either commit completely or leave no partial
  change.

- [ ] **8. Todos** — Add CRUD, assignee, due date, open/completed/cancelled
  states, assigned/unassigned/all filters, undated-first ordering, and
  completion audit fields. **Acceptance:** assign, filter, complete/cancel,
  and verify ordering in the browser and MCP.

- [ ] **9. Recurring todos** — Add the supported RFC 5545 subset (frequency,
  interval, weekdays, end date), next-occurrence-only materialization, skipped
  missed intervals, idempotent advancement, and an injectable household clock.
  **Acceptance:** completing/cancelling an occurrence produces only the next
  future occurrence, skips missed dates, respects the end date, and is safe to
  retry.

- [ ] **10. MCP and external-surface hardening** — Complete tool coverage for
  all implemented features, bearer/API-key authentication, protocol error
  mapping, Worker-compatible MCP session behavior, health checks, rate and
  payload limits, and no module-memory domain state. **Acceptance:** an MCP
  client can discover and execute the complete MVP tool set against the local
  Worker and receives the same business results as the browser.

- [ ] **11. Rewrite integration and cutover** — Run the full cross-feature
  acceptance suite against a fresh local D1 database, verify SSR/deep-link
  routes, secure cookies, migrations, deployment configuration, logs, and
  production secrets. If existing famplan.db data must be retained, run the
  explicitly approved export/transform/import process and verify counts and
  household ownership. **Acceptance:** complete a family workflow through the
  browser and MCP, redeploy/restart the Worker, and re-verify data and auth.

## Migration policy

Drizzle/D1 migrations are versioned and committed from step 1 onward. Each
schema change must have a local migration test against a fresh database and,
where relevant, an upgrade test from the previous migration. drizzle-kit push
or destructive reset may be used only for disposable local exploration;
deployment uses reviewed migrations.

The old Go SQLite schema is a source for behavioral parity and possible data
import. It is not the target schema because Better Auth changes account/session
ownership and D1 changes the runtime and migration model.

## Completion rule

Run automated unit/integration tests and the step's browser/MCP acceptance
handoff against a fresh local D1 database before checking an item. Add a unit
test only when it protects a non-trivial rule such as recurrence calculation,
tenant isolation, normalization, or atomic multi-write behavior. If blocked,
leave the item unchecked and record the blocker in the relevant implementation
change.
