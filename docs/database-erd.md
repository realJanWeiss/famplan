# Famplan database entity relationship diagram

This is the logical model for the TanStack Start application. The production
database is Cloudflare D1, accessed through Drizzle ORM. D1 is
SQLite-compatible, but schema changes are applied through committed,
versioned migrations from the first deployment.

Dates use ISO 8601 calendar dates (YYYY-MM-DD). Audit timestamps and completion
timestamps use UTC ISO 8601 timestamps. Calendar calculations use the
household's stored IANA timezone.

Better Auth owns the authentication tables. They are shown as logical entities
so their relationships to Famplan data are explicit; the exact generated
columns and table names are controlled by the enabled Better Auth version and
plugins and must be represented in the Drizzle schema/migrations.

~~~mermaid
erDiagram
    AUTH_USERS {
        text id PK "Better Auth user identifier"
        text username UK "username plugin"
        text display_name
        text email "auth schema field; not the product login requirement"
        timestamp created_at
        timestamp updated_at
        timestamp disabled_at "nullable application field"
    }

    AUTH_SESSIONS {
        text id PK
        text user_id FK
        text token UK
        timestamp expires_at
        timestamp created_at
        timestamp updated_at
    }

    AUTH_ACCOUNTS {
        text id PK
        text user_id FK
        text provider_id
        text account_id
        text password "managed by Better Auth; nullable for other providers"
        timestamp created_at
        timestamp updated_at
    }

    AUTH_VERIFICATIONS {
        text id PK
        text identifier
        text value
        timestamp expires_at
        timestamp created_at
        timestamp updated_at
    }

    AUTH_API_KEYS {
        text id PK
        text user_id FK
        text name
        text key_prefix UK
        text key_hash
        timestamp expires_at
        timestamp last_used_at "nullable"
        timestamp revoked_at "retired; all keys revoked"
        timestamp created_at
    }

    AUTH_JWKS {
        text id PK
        text public_key
        text private_key "encrypted by Better Auth"
        timestamp created_at
        timestamp expires_at "nullable"
    }

    OAUTH_CLIENTS {
        text id PK
        text client_id UK
        text user_id FK "nullable registrant"
        text redirect_uris "JSON array"
        boolean disabled
    }

    OAUTH_RESOURCES {
        text id PK
        text identifier UK "canonical MCP resource URL"
        text allowed_scopes "JSON array"
    }

    OAUTH_CLIENT_RESOURCES {
        text id PK
        text client_id FK
        text resource_id FK
    }

    OAUTH_CONSENTS {
        text id PK
        text client_id FK
        text user_id FK
        text scopes "JSON array"
        timestamp created_at
    }

    OAUTH_REFRESH_TOKENS {
        text id PK
        text token UK "hashed"
        text client_id FK
        text user_id FK
        text session_id FK "nullable"
        timestamp expires_at
        timestamp revoked "nullable"
    }

    OAUTH_ACCESS_TOKENS {
        text id PK
        text token UK "opaque token records; MCP uses signed JWTs"
        text client_id FK
        text user_id FK "nullable"
        text session_id FK "nullable"
        text refresh_id FK "nullable"
        timestamp expires_at
    }

    OAUTH_CLIENT_ASSERTIONS {
        text id PK "replay reservation"
        timestamp expires_at
    }

    HOUSEHOLDS {
        integer id PK
        text name
        text timezone "IANA name, for example Europe/Vienna"
        timestamp created_at
    }

    HOUSEHOLD_MEMBERS {
        integer id PK
        integer household_id FK
        text user_id FK "Better Auth user id"
        text role
    }

    CATALOGS {
        integer id PK
        text name
        text created_by_user_id FK "nullable"
        timestamp created_at
    }

    CATALOG_MEMBERS {
        integer id PK
        integer catalog_id FK
        text user_id FK
        text role "owner, editor, viewer"
    }

    HOUSEHOLD_CATALOGS {
        integer household_id FK
        integer catalog_id FK
        text access_role "viewer or editor"
        boolean is_default
    }

    UNITS {
        text code PK
        text name
        text symbol
        text dimension "mass, volume, or count"
        real base_multiplier
    }

    PRODUCTS {
        integer id PK
        integer catalog_id FK
        text name
        text normalized_name
        text default_unit_code FK
        timestamp archived_at "nullable"
        timestamp created_at
        timestamp updated_at
    }

    RECIPES {
        integer id PK
        integer catalog_id FK
        text name
        text description "nullable"
        real servings
        text created_by_user_id FK
        timestamp created_at
        timestamp updated_at
    }

    RECIPE_INGREDIENTS {
        integer id PK
        integer recipe_id FK
        integer product_id FK
        integer position
        real quantity_value "nullable for unspecified quantity"
        text unit_code FK "nullable with quantity"
        boolean optional
        text note "nullable"
    }

    RECIPE_STEPS {
        integer id PK
        integer recipe_id FK
        integer position
        text instruction
    }

    RECIPE_REVIEWS {
        integer id PK
        integer recipe_id FK
        text user_id FK
        integer rating "1 through 5"
        text comment "nullable"
        timestamp created_at
        timestamp updated_at
    }

    INVENTORY_ITEMS {
        integer id PK
        integer household_id FK
        integer product_id FK
        integer revision "optimistic concurrency token"
        real quantity_value
        text unit_code FK
        date expiration_date "nullable"
        text note "nullable"
        timestamp created_at
        timestamp updated_at
    }

    SHOPPING_LISTS {
        integer id PK
        integer household_id FK
        text name
        text system_key UK "grocery or null"
        timestamp created_at
        timestamp updated_at
    }

    SHOPPING_LIST_ITEMS {
        integer id PK
        integer shopping_list_id FK
        integer product_id FK
        real quantity_value
        text unit_code FK
        text note "nullable"
        integer revision "optimistic concurrency token"
        timestamp checked_at "nullable"
        integer checked_by_member_id FK "nullable"
        timestamp created_at
        timestamp updated_at
    }

    SHOPPING_TRANSFER_RECEIPTS {
        text id PK
        integer household_id FK
        integer source_item_id UK "captured ID; no FK to deletable row"
        integer source_revision
        boolean check_source
        integer member_id "captured member ID"
        integer product_id "captured product ID"
        text product_name
        real quantity_value
        text unit_code FK
        date expiration_date "nullable"
        text note "nullable"
        integer inventory_item_id "captured result ID"
        timestamp created_at
    }

    GROCERY_OPERATIONS {
        text id PK
        integer household_id FK
        text preview_token
        text decisions_json
        integer shopping_list_id "captured target ID"
        timestamp created_at
    }

    TODO_RECURRENCES {
        integer id PK
        integer household_id FK
        text title
        integer default_assignee_member_id FK "nullable"
        date start_date
        text recurrence_rule "RFC 5545 subset"
        date end_date "nullable"
        boolean active
        timestamp created_at
        timestamp updated_at
    }

    TODOS {
        integer id PK
        integer household_id FK
        integer recurrence_id FK "nullable"
        date occurrence_date "nullable"
        text title
        integer assignee_member_id FK "nullable"
        date due_date "nullable"
        text status "open, completed, or cancelled"
        timestamp completed_at "nullable"
        integer completed_by_member_id FK "nullable"
        timestamp created_at
        timestamp updated_at
    }

    MEAL_PLAN_ITEMS {
        integer id PK
        integer household_id FK
        date planned_date
        text meal_slot "breakfast, lunch, or dinner"
        integer recipe_id FK
        real servings
        integer created_by_member_id FK
        text note "nullable"
        timestamp created_at
        timestamp updated_at
    }

    AUTH_USERS ||--o{ AUTH_SESSIONS : has
    AUTH_USERS ||--o{ AUTH_ACCOUNTS : has
    AUTH_USERS ||--o{ AUTH_API_KEYS : owns
    AUTH_USERS o|--o{ OAUTH_CLIENTS : registers
    AUTH_USERS o|--o{ OAUTH_CONSENTS : grants
    AUTH_USERS ||--o{ OAUTH_REFRESH_TOKENS : authorizes
    AUTH_USERS o|--o{ OAUTH_ACCESS_TOKENS : authorizes
    AUTH_SESSIONS o|--o{ OAUTH_REFRESH_TOKENS : authenticates
    AUTH_SESSIONS o|--o{ OAUTH_ACCESS_TOKENS : authenticates
    OAUTH_CLIENTS ||--o{ OAUTH_CLIENT_RESOURCES : uses
    OAUTH_RESOURCES ||--o{ OAUTH_CLIENT_RESOURCES : permits
    OAUTH_CLIENTS ||--o{ OAUTH_CONSENTS : receives
    OAUTH_CLIENTS ||--o{ OAUTH_REFRESH_TOKENS : receives
    OAUTH_CLIENTS ||--o{ OAUTH_ACCESS_TOKENS : receives
    OAUTH_REFRESH_TOKENS o|--o{ OAUTH_ACCESS_TOKENS : renews
    AUTH_USERS ||--o{ HOUSEHOLD_MEMBERS : joins

    HOUSEHOLDS ||--o{ HOUSEHOLD_MEMBERS : contains
    HOUSEHOLDS ||--o{ HOUSEHOLD_CATALOGS : uses
    CATALOGS ||--o{ HOUSEHOLD_CATALOGS : shared_with
    CATALOGS ||--o{ CATALOG_MEMBERS : contains
    AUTH_USERS ||--o{ CATALOG_MEMBERS : joins
    AUTH_USERS o|--o{ CATALOGS : creates
    CATALOGS ||--o{ PRODUCTS : owns
    CATALOGS ||--o{ RECIPES : owns
    HOUSEHOLDS ||--o{ INVENTORY_ITEMS : owns
    HOUSEHOLDS ||--o{ SHOPPING_LISTS : owns
    HOUSEHOLDS ||--o{ TODO_RECURRENCES : owns
    HOUSEHOLDS ||--o{ TODOS : owns
    HOUSEHOLDS ||--o{ MEAL_PLAN_ITEMS : owns
    HOUSEHOLDS ||--o{ SHOPPING_TRANSFER_RECEIPTS : records
    HOUSEHOLDS ||--o{ GROCERY_OPERATIONS : records

    UNITS o|--o{ PRODUCTS : defaults_for
    UNITS o|--o{ RECIPE_INGREDIENTS : measures
    UNITS ||--o{ INVENTORY_ITEMS : measures
    UNITS ||--o{ SHOPPING_LIST_ITEMS : measures
    UNITS ||--o{ SHOPPING_TRANSFER_RECEIPTS : measures

    RECIPES ||--o{ RECIPE_INGREDIENTS : contains
    RECIPES ||--o{ RECIPE_STEPS : contains
    RECIPES ||--o{ RECIPE_REVIEWS : receives
    RECIPES ||--o{ MEAL_PLAN_ITEMS : plans
    PRODUCTS ||--o{ RECIPE_INGREDIENTS : used_as
    PRODUCTS ||--o{ INVENTORY_ITEMS : stocked_as
    PRODUCTS ||--o{ SHOPPING_LIST_ITEMS : requested_as

    SHOPPING_LISTS ||--o{ SHOPPING_LIST_ITEMS : contains
    TODO_RECURRENCES o|--o{ TODOS : generates

    AUTH_USERS o|--o{ RECIPES : creates
    AUTH_USERS ||--o{ RECIPE_REVIEWS : writes
    HOUSEHOLD_MEMBERS o|--o{ SHOPPING_LIST_ITEMS : checks
    HOUSEHOLD_MEMBERS o|--o{ TODO_RECURRENCES : default_assignee
    HOUSEHOLD_MEMBERS o|--o{ TODOS : assigned_to
    HOUSEHOLD_MEMBERS o|--o{ TODOS : completes
    HOUSEHOLD_MEMBERS o|--o{ MEAL_PLAN_ITEMS : creates
~~~

## Decisions represented in the model

- Better Auth is the source of truth for users, password credentials, browser
  sessions, and OAuth. MCP requires signed OAuth access tokens and checks current
  consent and account permissions on every request. Signing keys and OAuth
  records persist in D1; retired API-key hashes remain solely for audit history.
  Famplan does not maintain a second users table or browser token store.
- HOUSEHOLD_MEMBERS.user_id is a text foreign key to the Better Auth user
  identifier. Domain entity IDs remain integer SQLite IDs unless a later
  decision changes that convention.
- Products and recipes are scoped by catalog_id. Catalog members control editing;
  linked households have read access and can reference those definitions without
  copying them. A recipe's ingredients come from its own catalog. Stock, shopping,
  plans and tasks remain household-owned. Services validate every catalog or
  household scope because D1 has no application-level row security.
- Recipe authors and reviews reference accounts rather than household memberships.
  Each account has one review per recipe across all households.
- Meal plans use a required date and required slot: breakfast, lunch, or
  dinner.
- Todos are never implicitly deleted when completed or cancelled. Their status
  is open, completed, or cancelled.
- A recurring definition materializes only its next occurrence. Completing or
  cancelling that occurrence creates the next rule date strictly after the
  later of its occurrence date and the household's current date. Missed dates
  are skipped and (recurrence_id, occurrence_date) makes generation
  idempotent.
- Recurrence rules use a supported subset of RFC 5545 RRULE: frequency,
  interval, weekdays, and an optional end date.
- Ingredient quantities contain one value and one unit. Both may be empty when
  the quantity is intentionally unspecified; ranges are not stored.
- Shopping item completion is represented by checked_at and
  checked_by_member_id.
- Inventory and shopping-list revisions are integer compare-and-swap tokens;
  audit timestamps are not concurrency tokens.
- Put-away records one immutable SHOPPING_TRANSFER_RECEIPTS row per source item.
  The receipt captures source and result IDs without foreign keys to deletable
  rows, so history and idempotency survive later cleanup. Trigger-backed D1
  batches validate the source revision and create inventory atomically.
- GROCERY_OPERATIONS records each applied preview token and its structured
  uncertainty decisions, making repeated application idempotent.
- Recipe removal is permanent. It cascades to ingredients, steps, reviews, and
  meal-plan items. Products and inventory items are not removed.
- The permanent grocery list is identified by system_key = 'grocery'. A D1
  trigger or equivalent service-plus-constraint protection must prevent its
  deletion.
- Calendar dates are interpreted in the household timezone; audit timestamps
  are stored in UTC.

## Important uniqueness and integrity constraints

- AUTH_USERS.username is unique when the username plugin is enabled.
- AUTH_SESSIONS.token is unique.
- HOUSEHOLD_MEMBERS (household_id, user_id)
- CATALOG_MEMBERS (catalog_id, user_id)
- HOUSEHOLD_CATALOGS (household_id, catalog_id)
- PRODUCTS (catalog_id, normalized_name)
- RECIPE_INGREDIENTS (recipe_id, position)
- RECIPE_STEPS (recipe_id, position)
- RECIPE_REVIEWS (recipe_id, user_id)
- SHOPPING_LISTS (household_id, name)
- SHOPPING_LISTS (household_id, system_key)
- TODOS (recurrence_id, occurrence_date)
- MEAL_PLAN_ITEMS (household_id, planned_date, meal_slot)
- SHOPPING_TRANSFER_RECEIPTS (source_item_id)
- GROCERY_OPERATIONS (household_id, preview_token)

The database must also enforce positive servings and quantities where required,
valid units and status/slot values, and the paired-null rule for ingredient
quantity and unit. Where a cross-catalog or household invariant cannot be expressed by a
simple foreign key, the feature service must validate it before writing.
