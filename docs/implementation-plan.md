# Famplan MVP vertical sequence

Read `specifications.md`, `docs/architecture.md`, and `docs/database-erd.md`.
Execute the first unchecked item only. Each item includes schema, repository,
service, REST, MCP, SPA, and tests. REST and MCP share the service layer.

MVP database policy: one current SQLite schema; recreate the database on schema
changes. Defer versioned migrations until all MVP items are complete.

- [x] **0. Walking skeleton** — Go app, `cmd/famplan`, SQLite reset, `/api`,
  `/mcp`, embedded SPA, health/ping. **E2E:** one binary serves the SPA;
  `/api/health` and MCP ping succeed.

- [x] **1. Auth + household** — users, households, memberships, Argon2id,
  JWT, login, `/me`, middleware, two-user fixtures. **E2E:** both users log
  in; invalid tokens fail; household isolation and authenticated MCP work.

- [x] **2. Units + products** — seeded units; product CRUD, normalization,
  default unit, archive. **E2E:** create via MCP, view/edit/archive in SPA;
  normalized duplicates fail.

- [ ] **3. Recipes** — recipe CRUD, servings, products, ordered ingredients
  and steps, optional/unspecified quantities, member reviews, permanent
  cascade. **E2E:** two members review; edit/delete through SPA and MCP.

- [ ] **4. Meal planning** — date/slot/recipe/servings CRUD; slots are
  breakfast/lunch/dinner; one item per household/date/slot. **E2E:** assign,
  edit, remove, cross-check SPA/MCP; recipe deletion removes plan items.

- [ ] **5. Inventory** — product/quantity/unit/expiry/note CRUD; optional
  shopping source. **E2E:** add/edit/list/remove from SPA and MCP.

- [ ] **6. Shopping lists** — permanent grocery list; custom lists; item CRUD;
  check metadata; atomic check + optional inventory creation. **E2E:** grocery
  cannot be deleted; test check-only and check-with-inventory paths.

- [ ] **7. Todos** — CRUD, assignee, due date, `open`/`completed`/`cancelled`,
  assigned/unassigned/all filters, undated-first ordering. **E2E:** assign,
  filter, complete/cancel, and verify ordering in SPA and MCP.

- [ ] **8. Recurring todos** — RFC 5545 subset (frequency, interval, weekdays,
  end date); next occurrence only; skip missed intervals; idempotent advance;
  injectable household clock. **E2E:** complete/cancel and verify next future
  occurrence, skipped dates, and end date.

- [ ] **9. MVP integration** — full cross-vertical acceptance, restart
  persistence, fresh-database startup, SPA embedding, browser fallback,
  Raspberry Pi deployment docs. **E2E:** complete family workflow via SPA and
  MCP, restart, and re-verify data/auth.

- [ ] **Post-MVP: versioned migrations** — replace the destructive schema reset
  with embedded migrations; add upgrade and backup/rollback tests.

## Completion rule

Run automated tests and the step's E2E handoff against a fresh database before
checking the item. If blocked, leave it unchecked and record the blocker.
