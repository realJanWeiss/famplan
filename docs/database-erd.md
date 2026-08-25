# Database entity relationship diagram

This diagram is the proposed logical model for the Famplan SQLite database.
All dates use ISO 8601 calendar dates (`YYYY-MM-DD`), while audit and completion
timestamps use UTC ISO 8601 timestamps.

```mermaid
erDiagram
    HOUSEHOLDS {
        integer id PK
        text name
        text timezone "IANA name, for example Europe/Vienna"
        timestamp created_at
    }

    USERS {
        integer id PK
        text username UK
        text display_name
        text password_hash
        timestamp disabled_at "nullable"
        timestamp created_at
        timestamp updated_at
    }

    HOUSEHOLD_MEMBERS {
        integer id PK
        integer household_id FK
        integer user_id FK
        text role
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
        integer household_id FK
        text name
        text normalized_name
        text default_unit_code FK
        timestamp archived_at "nullable"
        timestamp created_at
        timestamp updated_at
    }

    RECIPES {
        integer id PK
        integer household_id FK
        text name
        text description "nullable"
        real servings
        integer created_by_member_id FK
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
        integer member_id FK
        integer rating "1 through 5"
        text comment "nullable"
        timestamp created_at
        timestamp updated_at
    }

    INVENTORY_ITEMS {
        integer id PK
        integer household_id FK
        integer product_id FK
        integer source_shopping_item_id FK "nullable"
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
        timestamp checked_at "nullable"
        integer checked_by_member_id FK "nullable"
        timestamp created_at
        timestamp updated_at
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

    HOUSEHOLDS ||--o{ HOUSEHOLD_MEMBERS : contains
    USERS ||--o{ HOUSEHOLD_MEMBERS : joins
    HOUSEHOLDS ||--o{ PRODUCTS : owns
    HOUSEHOLDS ||--o{ RECIPES : owns
    HOUSEHOLDS ||--o{ INVENTORY_ITEMS : owns
    HOUSEHOLDS ||--o{ SHOPPING_LISTS : owns
    HOUSEHOLDS ||--o{ TODO_RECURRENCES : owns
    HOUSEHOLDS ||--o{ TODOS : owns
    HOUSEHOLDS ||--o{ MEAL_PLAN_ITEMS : owns

    UNITS o|--o{ PRODUCTS : defaults_for
    UNITS o|--o{ RECIPE_INGREDIENTS : measures
    UNITS ||--o{ INVENTORY_ITEMS : measures
    UNITS ||--o{ SHOPPING_LIST_ITEMS : measures

    RECIPES ||--o{ RECIPE_INGREDIENTS : contains
    RECIPES ||--o{ RECIPE_STEPS : contains
    RECIPES ||--o{ RECIPE_REVIEWS : receives
    RECIPES ||--o{ MEAL_PLAN_ITEMS : plans
    PRODUCTS ||--o{ RECIPE_INGREDIENTS : used_as
    PRODUCTS ||--o{ INVENTORY_ITEMS : stocked_as
    PRODUCTS ||--o{ SHOPPING_LIST_ITEMS : requested_as

    SHOPPING_LISTS ||--o{ SHOPPING_LIST_ITEMS : contains
    SHOPPING_LIST_ITEMS o|--o{ INVENTORY_ITEMS : source_for
    TODO_RECURRENCES o|--o{ TODOS : generates

    HOUSEHOLD_MEMBERS o|--o{ RECIPES : creates
    HOUSEHOLD_MEMBERS ||--o{ RECIPE_REVIEWS : writes
    HOUSEHOLD_MEMBERS o|--o{ SHOPPING_LIST_ITEMS : checks
    HOUSEHOLD_MEMBERS o|--o{ TODO_RECURRENCES : default_assignee
    HOUSEHOLD_MEMBERS o|--o{ TODOS : assigned_to
    HOUSEHOLD_MEMBERS o|--o{ TODOS : completes
    HOUSEHOLD_MEMBERS o|--o{ MEAL_PLAN_ITEMS : creates
```

## Decisions represented in the model

- Meal plans use a required date and a required slot: `breakfast`, `lunch`, or
  `dinner`.
- Todos are never implicitly deleted when completed. Their status is `open`,
  `completed`, or `cancelled`.
- A recurring definition materializes only its next occurrence. Completing or
  cancelling that occurrence creates the next rule date strictly after the
  later of its occurrence date and the household's current date. This skips
  missed intervals instead of creating a backlog, avoids an arbitrary generation
  horizon, and avoids large numbers of unused rows. The unique pair
  `(recurrence_id, occurrence_date)` makes generation idempotent.
- Recurrence rules use a supported subset of RFC 5545 RRULE: frequency,
  interval, weekdays, and an optional end date.
- Ingredient quantities contain one value and one unit. No ranges are stored.
  Both fields may be empty when the quantity is intentionally unspecified.
- Shopping item completion is represented by `checked_at` and
  `checked_by_member_id`.
- Checking a shopping item may optionally create an inventory item in the same
  service operation. The optional source relationship provides traceability;
  checking an item alone does not automatically alter inventory.
- Recipe removal is permanent. It cascades to ingredients, steps, reviews, and
  meal-plan items. Products and inventory items are not removed.
- The permanent grocery list is identified by `system_key = 'grocery'`. A
  database trigger must prevent deletion of system lists.
- Password hashes are stored on users (preferably Argon2id). JWTs are stateless;
  there is no refresh-token entity.

## Important uniqueness constraints

- `HOUSEHOLD_MEMBERS (household_id, user_id)`
- `PRODUCTS (household_id, normalized_name)`
- `RECIPE_INGREDIENTS (recipe_id, position)`
- `RECIPE_STEPS (recipe_id, position)`
- `RECIPE_REVIEWS (recipe_id, member_id)`
- `SHOPPING_LISTS (household_id, name)`
- `SHOPPING_LISTS (household_id, system_key)`
- `TODOS (recurrence_id, occurrence_date)`
