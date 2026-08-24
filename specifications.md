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
The MCP server uses the endpoint /mcpThe RES API uses the endpoint /api
The MCP server and the REST API should share as much code as possible but especially the service layer for interacting with the database.
The database should be SQLite.

The website should be written with TanStack Start (React and TypeScript). No SSR, just SPA.
It should use TanStack Query for interacting with the REST API.

### Deployment

Self-hosting on Raspberry Pi in local network. Maybe exposing via Tailscale.

### Accounts

There are multiple family members. Adding/removing happens only via direct data base migrations.
Security is not very important as everything should be hosted due to the deployment decision. Authentication happens via username and password. The password is encrypted using bcrypt or something similar if there is a more modern and superior alternative.
Authorization happens via JWT for both web app and MCP.

### Todo system

I want to be able to CRUD todos and distribute them in my family.
I want to have recurring todos for things like the regular maintenance of my washing machine.
I want to list all todos to which I am assigned or the todos which are unassigned or all todos regardless of assignee. The list should be sorted based on the due date (todos without due date come first).

A TODO has a title, and assignee, a due date, and if it is a repeated TODO it has repetition properties (to be specified).

### Recipes management

CRUD recipes
I want to be able to add reviews (star ratings from 1 to 5). Each family member can add individual ratings.

Recipes have Ingredients, Preparation Steps, and the number of servings. An Ingredient has Product, a quantity, a flag if it is optional. Check if there is a standardized format. 

### Inventory management

CRUD inventory items

Inventory Item has a Product, a quantity and an expiration date.

### Shopping list management

CRUD shopping lists
There is one Grocery shopping list which cannot be removed.

A Shopping List has Shopping List Items. A Shopping List item has a Product and a quantity and a note (e.g., for specifying what alternative should be picked if the store does not have it).

### Meal planning

Family members can assign meals to days. They can also remove them.

A Meal Plan Item has a Recipe and a number of servings can be defined.
