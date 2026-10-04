---
title: Famplan (Family Life Planning System)
---

# Famplan specification

## Status and scope

This is the product and system specification for Famplan. The application is
the TanStack Start project under app/.

Famplan organizes household life around recipes, meal planning, shopping,
inventory, and todos. It has two interfaces:

- a mobile-friendly browser application for family members;
- an MCP server for assistants and other external clients.

MCP remains the foremost automation interface. The browser application remains
a complete interface.

The TanStack Start application is the only production runtime. The browser,
server functions, Better Auth routes, and MCP endpoint run from the same
Cloudflare Worker.

## Product requirements

### Browser information architecture and interaction

The primary browser navigation has four task-oriented destinations: Today,
Meals, Shop, and At home. Today combines today's planned meals, relevant tasks,
use-first stock, and a shopping summary. Meals contains recipe discovery and
the breakfast/lunch/dinner plan. Shop opens the active list before list
administration. At home opens searchable inventory before maintenance forms.
Household navigation retains product maintenance, the complete task list,
shopping-list management, MCP/API access, household switching, and account
actions.

Short edits open in modal bottom sheets on mobile and dialogs on wider screens.
They trap focus, close on Escape or mobile Browser Back, preserve the
originating context, keep editable content scrollable, and keep commit actions
visible. Primary interactive controls provide at least a 44 CSS-pixel touch
target. Drafts remain local until an explicit save; dismissing a sheet cancels
them.

### Accounts and households

- Each family member has a separate account so that ownership, assignment,
  reviews, and audit information can be attributed to a person.
- A user may belong to one or more households. Every household-owned record is
  isolated by the authenticated household membership.
- The initial product uses username and password sign-in. Account provisioning
  is available only to authenticated administrators through `POST /api/users`;
  it is not an MCP tool, and public self-registration is not required for the
  MVP.
- The account display name and username are distinct concepts. A username is a
  sign-in identifier; a display name is shown in the application.

### Todo system

Users can create, read, update, and delete todos and assign them to a family
member. A todo has a title, an optional assignee, an optional due date, and a
status: open, completed, or cancelled.

Users can list todos assigned to themselves, unassigned todos, or all todos.
Lists are sorted by due date, with todos without a due date first. Completed
and cancelled todos remain stored.

Recurring todo definitions use a supported subset of RFC 5545 recurrence rules:
frequency, interval, weekdays, and an optional end date. Only the next
occurrence is materialized. Completing or cancelling an occurrence creates the
next rule date strictly after the later of its occurrence date and the
household's current date. Missed intervals are skipped instead of creating a
backlog. Advancing an occurrence is idempotent.

### Recipe management

Users can create, read, update, and permanently delete recipes. A recipe has a
name, an optional description, and a positive number of servings.

A recipe contains ordered ingredients and ordered preparation steps. An
ingredient references a household product and has one quantity and one unit.
Quantity and unit may both be empty when the amount is intentionally
unspecified; ranges are not supported. An ingredient may be optional and may
have a note.

Each family member can maintain one 1-to-5-star review per recipe, with an
optional comment. Deleting a recipe permanently removes its ingredients, steps,
reviews, and meal-plan items. Products and inventory are not deleted by recipe
removal.

Recipe availability is derived for a chosen serving count and date. Comparable
inventory units are converted only within their catalogue dimension. Results
distinguish `at_home`, `possibly_at_home`, and `need_more`: incompatible stock
such as pieces against a grams requirement is shown as evidence but never
converted. Expired stock, optional ingredients, archived products, and
unspecified requirements remain explicit rather than silently becoming a
numeric shortfall.

### Product and unit management

The system maintains a seeded set of units with a dimension and conversion
multiplier. Products belong to a household, have a normalized name, may have a
default unit, and may be archived. Two active or archived products in the same
household may not have the same normalized name.

Active and archived products are maintained separately. Product creation and
editing remain available without dominating daily inventory work. A product's
default unit prefills new entries only; it does not constrain later units or
rewrite existing recipe, inventory, or shopping quantities. Referenced products
cannot be permanently deleted.

### Inventory management

Users can create, read, update, and delete inventory items. An inventory item
references a household product, has a quantity and unit, and may have an
expiration date and note.

Inventory entries remain separate batches when their expiry or notes differ.
Amount edits use an integer revision for optimistic concurrency. A stale save
must keep the user's draft and report the latest recorded amount instead of
overwriting it. Compatible unit changes convert through the unit catalogue;
changing dimensions clears the proposed amount and requires a newly measured
value. `Used it all` saves zero through the same operation. `Buy again`
deduplicates against an applicable unchecked Grocery item.

### Shopping lists

Each household has one permanent Grocery shopping list. It cannot be deleted.
Users can create, read, update, and delete additional shopping lists and their
items.

A shopping-list item references a product, has a quantity and unit, and may
have a note. It can be checked and records when and by whom it was checked.
Checking an item does not change inventory by itself. A check operation may
optionally create an inventory item as part of the same atomic operation.

Checking and unchecking use absolute desired state plus an expected item
revision. The browser may cache list browsing and queue final checked states in
an account-and-household-scoped client queue. Other shopping edits and put-away
require connectivity. The queue is never replayed for a different account or
household.

Put-away reviews the quantities and units actually purchased, which may differ
from those requested. One atomic operation creates inventory and immutable
transfer receipts. Each source shopping item can be transferred only once.
Receipt history and its captured product data remain after source or inventory
records are deleted, and surviving inventory IDs link directly to At home for
correction.

### Grocery generation from planned meals

From the meal-plan page or MCP, users can preview Grocery requirements for an
inclusive date range of at most 31 days, then apply the reviewed shortfall.
Ingredients scale by planned servings divided by recipe servings and combine
by product and compatible unit dimension. The preview shows required quantity,
recorded inventory, unchecked Grocery quantity, and quantity to add.

Inventory subtraction is optional and enabled by default. Only inventory with
no expiration date or an expiration date on or after the range end is counted.
Optional ingredients are excluded unless selected. Archived products and
unspecified amounts are excluded and reported for manual review. Incompatible
units remain separate and are reported; mass and volume are never converted
using an assumed density.

Applying preserves existing shopping items and adds the remaining shortfalls
in one atomic batch. A changed preview requires rebuilding before applying.
Concurrent applications cannot add the same outstanding quantity twice. Fresh
previews account for unchecked Grocery items, including earlier additions;
checked items are excluded. Generation does not reserve or consume inventory,
and never removes purchases when the meal plan is reduced. The first version
supports at most 100 product/dimension groups per preview.

An uncertain preview row requires one explicit decision: keep it off the list,
buy the recipe requirement, or provide a measured quantity and unit. Decisions
are part of the reviewed preview application. A changed plan, inventory, or
Grocery snapshot invalidates the preview. A durable operation receipt makes
repeated application with the same reviewed decisions idempotent.

MCP exposes `preview_grocery_list` and `apply_grocery_list`. Applying requires
the preview's date range, options, and `preview_token`.

### Meal planning

Users can assign a recipe to a household date and one required meal slot:
breakfast, lunch, or dinner. A meal-plan item stores the planned servings and
may have a note. There is at most one item for a household, date, and meal
slot. Users can create, read, update, and remove meal-plan items.

Breakfast, lunch, and dinner are equally available in the browser. Moving or
creating a meal in an occupied slot requires the destination item's latest
timestamp and an explicit replacement; the service never silently overwrites
an occupied slot.

## Technical decisions

### Application stack

The application uses the scaffolded configuration:

- React and TypeScript;
- TanStack Start with TanStack Router's file-based routing;
- server-side rendering and Start server capabilities;
- TanStack Form for mutations and form state;
- TanStack Query for client caching and asynchronous UI state where it adds
  value;
- TanStack Store for small client-only state;
- the MCP SDK in a Worker-compatible TanStack Start server route;
- pnpm as the package manager.

The application source and deployment configuration live under app/.

### Server and data access

TanStack Start server functions are the default application boundary for
browser reads and writes. They provide typed, same-origin calls from route
loaders and components. Server routes are used for externally callable HTTP
surfaces such as Better Auth, administrative account provisioning, health
checks, and MCP.

The application does not require a standalone REST API. A compatibility or
public HTTP API may be added later as a deliberate decision; it must call the
same feature services as the browser and MCP surfaces if it is introduced.

Drizzle ORM is the data-access layer. Cloudflare D1 is the production database
and canonical persistence layer. D1 is SQLite-compatible, but the
application must follow D1's Worker API constraints rather than assuming a
long-lived local SQLite connection or interactive transactions.

### Authentication and authorization

Better Auth owns account credentials, password hashing, browser sessions, and
auth-related database tables. The username plugin preserves username/password
sign-in. Better Auth's generated schema is managed through Drizzle migrations;
the domain schema must reference the Better Auth user identifier instead of
maintaining a second password or user-account implementation.

Browser authentication uses secure, same-origin cookie sessions. The
browser does not store access tokens in local storage.

MCP authenticates with resource-bound OAuth access tokens issued by Better Auth
using authorization code + S256 PKCE and explicit user consent. Dynamic client
registration supports external clients; CIMD is disabled. Tokens require
`mcp:tools`; browser cookies, session bearer tokens, and manual API keys are
rejected. Disconnecting a client revokes refresh tokens and immediately blocks
its access tokens. MCP
resolves the active user and current memberships into the same user and
household context used by browser requests. MCP does not introduce a second
user database or a second authorization model.

All reads and writes of household data require an authenticated user with a
membership in the selected household. Authorization is enforced at the server
function, server-route, or MCP handler boundary and again by feature-service
household scoping. Client-side route guards are for user experience only.

### Deployment

The deployment target is a Cloudflare Worker. The Worker serves the TanStack
Start application, SSR responses, static assets, server functions, Better Auth
routes, and MCP.

The Worker receives its D1 database through a binding and receives secrets
through Cloudflare Worker secrets or bindings. Local development uses the
Cloudflare-compatible local runtime through Wrangler. There is no
local-machine deployment requirement for the application.

### Database evolution and atomicity

The application uses versioned Drizzle/D1 migrations from the first application
schema. Destructive schema reset is allowed only for disposable local test
databases and is never a deployment strategy.

Operations that must be all-or-nothing, especially shopping-item check plus
optional inventory creation, use a D1 batch transaction. Feature services own
the operation and its validation; callers must not implement partial versions
of it.

All calendar dates are interpreted in the household's IANA timezone. Audit
timestamps are stored as UTC timestamps. The application must not derive a
household's current date from the Worker host timezone.

## Cross-cutting acceptance rules

- Browser and MCP operations for the same feature produce equivalent business
  results.
- Every household-owned query includes an authenticated household scope.
- Validation errors are returned in a stable, transport-appropriate shape and
  do not expose password hashes, session tokens, API keys, or other secrets.
- Recipe deletion, grocery-list protection, recurrence advancement, and
  shopping check plus inventory creation are enforced in the service and by
  database constraints where the constraint can be expressed there.
- Production code is compatible with the Cloudflare Workers runtime and does
  not depend on Node-only filesystem, process, or TCP behavior.
- A fresh local D1 database can be migrated, seeded, and exercised through the
  browser and MCP acceptance tests.
- The optional `pnpm --filter app seed:ui-demo` script creates an idempotent,
  task-oriented demonstration scenario through MCP. It accepts only a plain
  HTTP localhost base URL and does not change the minimal default test seed.

## Related design documents

- Database ERD: docs/database-erd.md
- Application architecture: docs/architecture.md
- Release checklist: docs/release-checklist.md
