# Famplan redesign — annotated screen specification

[Implementation plan](README.md) · [Editable review document](screens.html)

These are **screenshots of the proposed interface**, rendered in a browser with sample data. They do not depict implemented application changes. Mobile layouts use 375px width; longer pages are captured in full so every illustrated control can be inspected. Bottom-sheet screenshots show the overlay above the originating page.

## 01 — Today and At home

Four stable destinations, visible household access, lunch and dinner on Today, searchable inventory, and amounts as direct entry points to sheets.

![Today and inventory](screenshots/01-today-and-inventory.jpg)

## 02 — Quantity and inventory detail sheets

The amount opens a bottom sheet. Steppers stay inside it. Details, expiry, notes, another batch and removal remain available; incompatible unit changes require a measurement.

![Inventory bottom sheets](screenshots/02-inventory-bottom-sheets.jpg)

## 03 — Three-state ingredient availability

At home, Possibly at home and Need more, with recorded amounts visible. Bananas in pieces cannot prove coverage of a recipe quantity in grams. A recipe can have both missing and uncertain ingredients.

![Recipe availability and quantity evidence](screenshots/03-recipe-availability.jpg)

## 04 — Grocery review when units cannot be compared

Known shortfalls remain calculated. The user explicitly decides whether to leave uncertain stock off the list, buy the recipe amount or enter a quantity. The choice never rewrites inventory or creates a conversion factor.

![Grocery uncertainty review](screenshots/04-grocery-uncertainty-review.jpg)

## 05 — Breakfast, lunch and dinner

All three meal slots remain supported. Date, meal and servings are explicit in the planning sheet. Occupied slots require deliberate replacement.

![Planning all meal slots](screenshots/05-breakfast-lunch-dinner.jpg)

## 06 — Shopping and put-away

Stable rows, check/uncheck without Undo, visible offline state, and actual purchased quantities. The offline screenshot disables put-away; the connected review demonstrates buying 3 pieces against a list quantity of 300 g.

![Shopping and actual purchase review](screenshots/06-shopping-and-put-away.jpg)

## 07 — Household menu and product maintenance

Products, full Tasks, shopping lists, MCP/API access, household switching and sign-out remain reachable. Active and Archived product views preserve the maintenance workflow.

![Household menu and products](screenshots/07-household-and-products.jpg)

## 08 — Product edit, archive and list administration

Edit product names/defaults; archive and restore; explain why referenced products cannot be deleted. Preserve custom-list creation, selection, rename and deletion, with Grocery’s existing protections.

![Product and shopping list management](screenshots/08-product-edit-and-lists.jpg)

## 09 — Recipe editing and cooking

Dedicated authoring views, readable cooking steps, scaled ingredients, optional metadata and complete recipe actions. Finishing cooking never silently deducts stock.

![Recipe authoring and cooking](screenshots/09-recipe-editing-and-cooking.jpg)

## 10 — Tasks and recipe reviews

Full task access, statuses and recurring schedules, plus personal recipe ratings and comments. Existing capabilities remain available away from the default browsing view.

![Tasks and family recipe reviews](screenshots/10-tasks-and-reviews.jpg)

## 11 — Empty state and save failure

First use gives a direct starting action. A failed quantity save retains its draft in the bottom sheet with an explicit retry.

![Empty state and preserved failed edit](screenshots/11-empty-error-and-quick-add.jpg)

## 12 — Contextual product creation and completed put-away

Create a missing product without leaving the shopping-item draft. Find completed transfers and their exact inventory entries; correction happens in At home without a Shop Undo banner.

![Contextual creation and transfer result](screenshots/12-quick-add-and-transfer-history.jpg)

## 13 — Task details and existing-meal actions

Assignee, due date, status and recurrence stay editable. Existing meals can be opened, moved, scaled, replaced, annotated and removed.

![Task details and meal actions](screenshots/13-task-detail-and-meal-actions.jpg)

## 14 — Desktop planning workspace

The same destinations with recipes alongside the plan. Breakfast, lunch and dinner remain explicit; the sample shows three days of a selectable week. Ingredient uncertainty remains visible while planning.

![Desktop planning workspace](screenshots/14-desktop-workspace.jpg)

## Review-source notes

- `screens.html`, `screens.css` and `screens.js` are static documentation assets, not app components. Their controls illustrate states; only the review-board selector navigates between them.
- They load no remote resources and make no application API calls.
- The screenshot boards were captured at a 1200px review viewport and 85% board scale. The illustrated mobile page layout width is 375px before that presentation scaling.
- Real implementation must separately verify small/short viewports, scrolling, the mobile keyboard, safe areas, focus behaviour, accessibility and persistence. The full-length screenshots are not evidence that those runtime behaviours exist yet.
