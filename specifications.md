---
title: Famplan (Family Life Planning System)
---

## Destination

A build-ready product specification for a family life planning system whose primary interface is an MCP server and whose secondary interface is a mobile-friendly website. The specification covers recipes, meal planning, shopping lists, inventory, and todo system..

## Notes

- Domain: household life organization.
- MCP is the foremost interface. The website remains a complete, practical interface for family members.
- Each family member will have a separate account to support future personalized features, even though the initial data is household-oriented.
- Prefer zero-cost hosting. A Raspberry Pi exposed privately through Tailscale is the leading option, not yet a locked decision.

## Decisions so far

### Technological stack

The MCP server should be written in Go.
There should be also a REST API which is used by the website. The REST API and the MCP server should be the same application.
The MCP server uses the endpoint /mcp. The REST API uses the endpoint /api.
The MCP server and the REST API should share as much code as possible but especially the service layer for interacting with the database.
The database should be SQLite.

The website should be written with TanStack Start (React and TypeScript). No SSR, just SPA.
It should use TanStack Query for interacting with the REST API.
The SPA build is served by the Go application.

### Deployment

Self-hosting on Raspberry Pi in local network. Maybe exposing via Tailscale.

### Accounts

There are multiple family members. Adding/removing happens only via direct data base migrations.
Security is not very important as everything should be hosted due to the deployment decision. Authentication happens via username and password. Passwords are hashed using Argon2id.
Authorization happens via JWT for both web app and MCP.
JWTs are stateless; refresh tokens are not required.

### Todo system

I want to be able to CRUD todos and distribute them in my family.
I want to have recurring todos for things like the regular maintenance of my washing machine.
I want to list all todos to which I am assigned or the todos which are unassigned or all todos regardless of assignee. The list should be sorted based on the due date (todos without due date come first).

A TODO has a title, an optional assignee, an optional due date, and a status (`open`, `completed`, or `cancelled`). Completed TODOs remain in the database.

Recurring TODO definitions use a supported subset of RFC 5545 recurrence rules. Only the next occurrence is materialized. Completing or cancelling it creates the next rule date strictly after the later of its occurrence date and the household's current date, skipping missed intervals instead of creating a backlog.

### Recipes management

CRUD recipes
I want to be able to add reviews (star ratings from 1 to 5). Each family member can add individual ratings.

Recipes have Ingredients, Preparation Steps, and the number of servings. An Ingredient has Product, a quantity, a flag if it is optional. Check if there is a standardized format. 

An ingredient has one quantity and one unit; ranges are not supported. The quantity and unit may both be empty when the amount is intentionally unspecified. Removing a recipe permanently removes its ingredients, preparation steps, reviews, and meal plan items.

### Inventory management

CRUD inventory items

Inventory Item has a Product, a quantity and an expiration date.

### Shopping list management

CRUD shopping lists
There is one Grocery shopping list which cannot be removed.

A Shopping List has Shopping List Items. A Shopping List item has a Product and a quantity and a note (e.g., for specifying what alternative should be picked if the store does not have it). An item can be checked and records when and by whom it was checked.

Checking an item may optionally create an inventory item in the same operation. Merely checking it does not automatically alter inventory.

### Meal planning

Family members can assign meals to days and to one of the required meal slots: breakfast, lunch, or dinner. They can also remove them.

A Meal Plan Item has a Recipe and a number of servings can be defined.

## Database design

The proposed SQLite entity relationship model and its design decisions are
documented in [docs/database-erd.md](docs/database-erd.md).

## Application architecture

The accepted repository structure, package boundaries, dependency direction,
and frontend organization are documented in
[docs/architecture.md](docs/architecture.md).
