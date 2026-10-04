# Household sharing and explicit MCP scope

An account owns its login, browser sessions, and OAuth client grants. Catalogs own product and recipe
definitions. Households own stock, shopping lists, meal plans and tasks. An account
uses the selected household as its browser working context.

```mermaid
erDiagram
    USER ||--o{ OAUTH_CONSENT : grants
    USER ||--o{ CATALOG_MEMBER : joins
    CATALOG ||--o{ CATALOG_MEMBER : grants_permission
    CATALOG ||--o{ PRODUCT : contains
    CATALOG ||--o{ RECIPE : contains
    CATALOG ||--o{ HOUSEHOLD_CATALOG : shared_with
    HOUSEHOLD ||--o{ HOUSEHOLD_CATALOG : uses
    USER ||--o{ HOUSEHOLD_MEMBER : joins
    HOUSEHOLD ||--o{ HOUSEHOLD_MEMBER : contains
    HOUSEHOLD ||--o{ INVENTORY : records
    PRODUCT ||--o{ INVENTORY : referenced_by
    HOUSEHOLD ||--o{ MEAL_PLAN : records
    RECIPE ||--o{ MEAL_PLAN : referenced_by
```

## Everyday browser use

The household is the only global selection. Creating a household automatically
creates its own collection of products and recipes, with editing available to
its household members. Products and recipes from all linked collections appear
together. Opening a recipe never changes a selection or requires a catalog ID.

New items are saved to the household's default editable collection. Existing
items are edited in their original collection, even when another collection is
the default. Recipe ingredient pickers and inline product creation use the
recipe's collection, preserving references within it. Browser mutations carry
an explicit household ID; legacy catalog cookies are ignored.

Sharing settings at `/app/sharing` let collection owners share their products
and recipes with another household by its exact name. “Can view” grants read
access; “Can edit” also grants editing to current and future members. The
receiving household's default destination remains unchanged. Sharing never
exposes stock, shopping lists, tasks, or meal plans. Sharing again updates the
household's permission. Direct account permissions still apply independently.

Advanced collection settings allow a household administrator to add a separate
collection for deliberate sharing. If the household has several editable
collections, an administrator can choose where new items are saved. No choice
is shown during ordinary product or recipe creation. `/app/catalogs` redirects
to Sharing for existing bookmarks.

## Ownership and permissions

- Catalogs remain the internal boundary for product and recipe definitions.
  Owners can manage sharing; editors can maintain definitions; viewers can read
  and write their own reviews.
- A household link grants its members view or edit access. Direct catalog
  membership and household access combine using the strongest permission.
  Household administrator status alone does not grant editing of an incoming
  shared collection.
- One household can use several collections; several households can use the
  same collection. Stock and plans reference original product and recipe IDs.
- Each recipe's ingredients reference products in the same collection.
- Authors and reviews belong to user accounts. An account has one review per
  recipe across all households.
- `create_household` normally creates an independent collection. MCP callers
  can deliberately reuse an owned collection with `catalog_id`.

## MCP interface

The connection authenticates the account once. No per-call scope headers are
needed. `households` and `catalogs` discover accessible IDs and permissions;
`catalogs` also returns the IDs of the user's households using each catalog.
`me` returns account identity and accessible resources; an optional `household_id`
includes that household's membership details.

Products and recipes require `catalog_id`:

```json
{"name":"create_product","arguments":{"catalog_id":4,"name":"Rice","default_unit_code":"g"}}
```

Inventory, shopping, meal plans and tasks require `household_id`:

```json
{"name":"create_inventory_item","arguments":{"household_id":12,"product_id":35,"quantity_value":500,"unit_code":"g"}}
```

Recipe availability also requires `household_id` because stock differs per
household. `list_units`, discovery and resource creation work without a selected
household. Scope arguments never grant permission: every call checks account
access and mutations check the required role. Missing scopes fail schema
validation; inaccessible scopes return a tool error. MCP ignores browser selection
cookies and `X-Famplan-Household-ID`.

This changes the existing MCP contract: product and recipe calls now supply
`catalog_id`, and household operations supply `household_id` explicitly.

## Migration and future changes

Migration `0002_shared_catalogs` creates one catalog per existing household,
links it, and moves the definitions while preserving IDs, children, account
attribution, stock, plans and transfer history. Existing household members become
catalog editors; existing owners become catalog owners, preserving their current
editing access. The same migration preserves existing credentials
while removing their household ownership. It also adds household view/edit
permissions and the preferred destination for new items, initializes one default
per household, and enables household editing of collections created by their
owners. Explicit account permissions continue to apply.

Existing catalogs are not merged automatically. The same product name in two
catalogs can represent different definitions; sharing one catalog avoids future
copies across households. Catalog links and memberships remain separate join
tables, so a future family/group feature can organize resources without becoming
the authentication boundary or changing product and recipe identity.
