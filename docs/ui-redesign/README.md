# Famplan UI redesign plan

Status: proposed implementation plan, incorporating the feedback of 19 September 2026. The application source has not been changed. The starting working tree was clean after the discarded changes.

This plan replaces the form-first experience with four task-oriented destinations: **Today, Meals, Shop, At home**. It retains every existing capability, including less frequent maintenance actions.

The companion [screen specification](SCREENS.md) contains **14 annotated screenshot boards: 26 mobile states and one desktop workspace**. These are browser-rendered design mockups with sample data, not screenshots of implemented application features. Their [editable source](screens.html) is a standalone, offline-capable review document.

## 1. Decisions from the review

| Feedback | Decision | Screens |
| --- | --- | --- |
| Maintenance must remain possible | A household menu exposes Products, full Tasks, shopping-list management, MCP/API access, household switching and account/sign-out. Product actions retain their current constraints. | 13–16, 25–26 |
| Prefer bottom sheets for amounts | Tapping any At home amount opens a focused bottom sheet. Steppers live inside the sheet. Save commits once; Cancel leaves the item unchanged. | 03–04, 22 |
| Shop does not need Undo | No Undo banner for checking, unchecking, shopping-item edits or put-away. Tap again to uncheck; reopen details to correct amounts. Completed put-away links to the created inventory entries. | 11–12, 24 |
| Plan lunch as well as dinner | Breakfast, lunch and dinner remain separate, equally supported slots. Planning always includes date, slot and servings. | 01, 09–10, 26, desktop |
| Bananas may be pieces at home and grams in recipes | Availability has three ingredient states, including **Possibly at home**. Show actual recorded quantities and units. Never infer a pieces-to-grams conversion. | 05–08, 12 |

### The main interaction rules

- Show the content and the next useful action before showing creation or maintenance forms.
- Keep selection, edits, feedback and recovery close to the object being changed.
- Use bottom sheets for small mobile decisions; dedicated pages for recipe authoring and other long tasks.
- Keep four labelled destinations visible without a horizontally scrolling navigation bar.
- Use at least 44 × 44 CSS-pixel touch targets for primary controls, with 16px editable text, safe-area padding, visible focus and no hover-only actions.
- Preserve the originating list position and return focus after closing a sheet. Mobile Back and Escape close the topmost sheet before leaving the page.
- A modal sheet makes background content inert, traps focus, has an accessible name and a visible close action. The keyboard must leave the active field and commit action reachable.
- Use warm neutral surfaces, restrained green, clear typography and fewer enclosing panels. Lists prioritise legibility; recipe browsing can use optional food imagery.

## 2. Navigation and capability preservation

The existing route URLs can serve the new organisation. This does not require redirects or compatibility routes. The shell groups related routes under the same active destination.

| Destination / route | Default experience | Complete capabilities still reachable |
| --- | --- | --- |
| Today — `/app` | Planned meals for today, due tasks, use-first prompts, shopping entry point | Open each meal, task and relevant stock item; add a task; open full Tasks |
| Meals / Recipes — `/app/recipes` | Browse and search recipes; clear availability evidence | Create, read, edit and delete recipes; ordered ingredients and steps; optional ingredients, unspecified amounts and notes; servings; personal reviews |
| Meals / This week — `/app/meal-plan` | Day agenda on mobile; week alongside recipes on desktop | Plan, move, edit servings/note, replace and remove breakfast/lunch/dinner; preview and apply groceries for a date range |
| Shop — `/app/shopping` | Active grocery list immediately visible | Check/uncheck; add/edit/remove items; change item list; create/select/rename/delete custom lists; permanent Grocery protections; review put-away and find completed transfers |
| At home — `/app/inventory` | Searchable stock with Use first emphasis | Add an inventory entry; adjust amount/unit in a sheet; edit product, expiry and note; remove; maintain separate batches |
| Today / All tasks — `/app/todos` | Mine, unassigned or all; open by default | Create/read/edit/delete; assign; change due date; complete/cancel/reopen; view history; create/edit/pause/remove recurring schedules |
| Household / Products — `/app/products` | Searchable product list with Active and Archived views | Add; rename; change default unit; archive; restore; delete when unreferenced |
| Household / MCP & API access — `/app/mcp` | Existing integration setup and key management | Preserve all existing API-key and MCP-access operations and role checks |
| Household menu / existing session actions | Household identity and account details | Switch between memberships and sign out; keep the existing authentication and membership model |

Selecting a product or ingredient can create a missing product in context without losing the surrounding draft. Search existing normalised names first. If a concurrent creation finds a duplicate, offer/select the existing product instead of discarding the draft.

Product defaults only prefill new entries. A default of `pcs` does not prevent a recipe or inventory item from using `g`. Updating the default must not rewrite existing quantities. Archiving keeps references; restoring returns a product to selection. Referenced products cannot be deleted. Permanent recipe deletion must explain that its ingredients, steps, reviews and planned meals are removed; removing one planned meal only removes that plan entry.

![Household navigation and product maintenance](screenshots/07-household-and-products.jpg)

## 3. Quantities and availability

### Ingredient state contract

Availability is computed for a product, a required amount/unit, a serving count and a relevant date. It is derived from existing inventory records and the unit catalogue; it is not a stored stock-status flag.

| State | Rule | Example shown to the user |
| --- | --- | --- |
| **At home** | Eligible stock in compatible units covers the required amount. | “Need 200 g flour · at home 500 g” |
| **Possibly at home** | Eligible stock exists, but incompatible units or an unspecified required amount prevent proving that it covers the requirement. | “Need 300 g bananas · at home 3 pcs” |
| **Need more** | Comparable stock has a known shortfall and no additional eligible, non-comparable stock could cover it; or no positive eligible stock is recorded. | “Need 250 ml milk · at home 100 ml · need 150 ml more” |

More precise rules:

1. Match the **same household product ID**, not a similar name.
2. Sum compatible stock using the catalogue’s dimension and base multiplier. Grams and kilograms can be compared. Pieces and grams cannot. Neither density nor an average piece weight is assumed.
3. Sum repeated required ingredients before comparing. Multiple inventory entries can contribute without merging or losing their expiry dates.
4. If comparable stock is sufficient, the result is At home even if extra stock exists in other units.
5. If comparable stock is insufficient **and** additional stock has incompatible units, the result is Possibly at home. Show both: for example, “100 g + 3 pcs recorded; need 300 g”. Do not label the unproven remainder as a certain shortfall.
6. If the same product is required in several incompatible dimensions, one inventory entry must not be counted as covering both demands. Keep the groups separate and mark the unresolved demand for review.
7. Zero-quantity entries do not count as available. A date in the past is not counted for a future meal. An undated entry may be counted, but must remain visibly undated rather than being described as guaranteed fresh.
8. For a single recipe, use the chosen meal date, or the household’s current date when no date is selected. For the multi-day grocery preview, initially retain the existing conservative policy: count stock only if undated or lasting through the range end. Explain excluded stock. Do not imply per-meal stock allocation that has not been implemented.
9. Unspecified required quantities cannot establish sufficiency. If stock exists, show Possibly at home with the quantity recorded. With none recorded, show “Not recorded · amount to check” within the missing/manual-review group rather than inventing a numeric shortfall.
10. Optional ingredients are excluded from the required counts unless selected. Archived products and unspecified amounts remain visible for manual review; existing ingredients are not silently dropped from recipe detail.

Recipe cards show independent counts: **“1 ingredient missing · 1 to check”**. A missing ingredient must not hide uncertain ingredients. A card may say “Ingredients at home” only when all included requirements are provably covered by recorded eligible quantities. A failed or still-loading inventory query produces “Availability unavailable” or a loading state, never “missing”.

“At home” is not the same as “on the shopping list”. Unchecked shopping quantities can satisfy a grocery shortfall but cannot make a recipe’s physical stock indicator turn green.

### Grocery review of uncertain amounts

Show the required quantity, comparable recorded quantity, non-comparable recorded quantities, and existing unchecked shopping quantities separately. An uncertain row requires an explicit choice before the reviewed batch is applied:

- **Keep this off the list** after checking what is available for the selected meals.
- **Buy the recipe amount**, less any independently comparable covered amounts.
- **Enter what to buy**, with a quantity and unit chosen by the user.

The choice belongs to this reviewed grocery plan. It does not create a conversion factor, change inventory or mark the recipe permanently available. Changing the range, meals, portions, included ingredients, inventory or relevant shopping data invalidates the affected review. Rebuild from fresh data and review again.

Repeated application must not duplicate additions, including manual incompatible-unit choices. Persist/recognise the reviewed operation at the service boundary and carry structured row decisions through token validation; a client-only checkbox is insufficient. Do not implement uncertainty by extracting text from today’s warning strings.

![Availability and the banana example](screenshots/03-recipe-availability.jpg)

![Reviewing incompatible quantities before generating groceries](screenshots/04-grocery-uncertainty-review.jpg)

## 4. At home

Tapping an amount opens a bottom sheet for that inventory entry. The sheet contains the current value, an amount input, an appropriate unit selector, count steppers when relevant, **Used it all**, a link to details, Cancel and Save amount. Counts use count-sized increments; weights and volumes prioritise numeric entry rather than an arbitrary `0.1` increment.

Edits remain drafts until saved. If the user changes between compatible units, either convert visibly using the unit catalogue or enter a replacement measurement. If changing dimensions, clear the proposed amount and require a new measured amount before saving; never reinterpret the old number under the new unit. For example, changing `3 pcs` to grams must not produce `3 g`.

When several batches exist, show their quantities and expiry information separately. Selecting an aggregated product first exposes its batches; an amount editor always has an unambiguous target. Same-dimension totals are allowed, but never collapse `3 pcs + 200 g` into one number.

“Used it all” sets the draft to zero and uses the same commit. A subsequent Buy again action is explicit and deduplicates against applicable unchecked shopping entries. Add and full-detail edits use their own contextual sheet. A stale edit must keep the user’s draft and show the latest recorded value before replacing someone else’s change.

An optional short Undo is reserved for an At home “used it all” commit and must not overwrite a subsequent household edit. There is no general Undo system in Shop. Standard amount corrections use the explicit sheet.

![Quantity changes and item details in bottom sheets](screenshots/02-inventory-bottom-sheets.jpg)

## 5. Shop and put-away

### Building and using a list

- Open the last selected list, defaulting to Grocery. Put the actual list above list-administration controls.
- Quick add finds products and captures quantity, unit and optional note; an item’s secondary detail action opens a sheet for edits, moving to another list or removal.
- Make the check target large. A quantity/details control is separate from that target so opening details never checks the item.
- Preserve visible row order throughout a shopping session. The current service sorts checked items after unchecked items, so the client must maintain session order or request a stable server order. Realtime refreshes must not make the next target jump.
- Checked state can be reversed by tapping again. **Do not show Shop Undo.** Show errors inline and quiet, useful sync status.
- Custom list creation, selection, renaming and deletion remain behind the list picker. Grocery remains permanent and cannot be renamed or deleted.
- Category/aisle grouping is a later enhancement unless real category metadata is added. Do not invent grouping from product names.

### Offline and concurrent edits

The first offline scope is cached list browsing plus check/uncheck. Persist the final desired checked state per item in a household/account-scoped queue; send absolute states instead of replaying toggles. Show pending or failed state on the affected item. On a revision conflict, keep the server’s latest result visible and offer a direct retry instead of silently overwriting another person’s action.

Preserve drafts for additions and edits that require connectivity. Put-away requires a connection and successful reconciliation of pending checks. Clear scoped cached data/queued operations on sign-out or account change; never replay them in another household. Installation/service-worker and cache strategy must be verified on supported mobile browsers before claiming offline support.

### Put-away transaction

1. Select checked, not-yet-transferred items.
2. Review the quantity and unit actually purchased, with optional expiry and note. Buying `3 pcs` against a `300 g` list entry is valid; inventory receives `3 pcs`.
3. Commit the selected batch atomically. Unbought and unselected items stay on the list.
4. Record a durable transfer receipt and the inventory-entry links. Show completion with a link to the exact created entries under At home.
5. Prevent duplicate transfer on repeated taps, retries, reconnects, page reloads, rechecking or competing household members. Each shopping item has one immutable transfer identity; a future purchase uses a new shopping item.
6. Keep receipt history after stock is consumed or removed, so deletion of an inventory entry cannot make a purchase transferable again.

A service-owned operation, transaction boundary and uniqueness checks are required. The current optional single-item check-plus-inventory action already uses a D1 batch, but it does not provide this durable multi-item transfer lifecycle. Browser and MCP operations should call the same transfer logic. Preserve the atomic combined check-and-transfer capability for MCP as an explicit domain operation while the UI uses the two separate moments.

The completed transfer does not display Undo. Correct its quantities through the linked inventory entries. Deleting a custom list must not remove transfer history or make its purchases transferable again.

![Shopping without Undo and reviewing actual purchase quantities](screenshots/06-shopping-and-put-away.jpg)

## 6. Meals, Today and the rest of the application

### Meals

Recipes is the default browsing view; This week is an adjacent view. Recipe detail owns instructions, scaled ingredients, reviews and actions to Plan this meal, Review what to buy and Start cooking.

Mobile planning uses a day agenda with **breakfast, lunch and dinner**. A slot tap prefills the date and slot. Planning from a recipe requires an explicit slot selection. All flows retain servings and optional notes. Moving or replacing a meal must display an occupied destination and require a deliberate Replace action. No automatic slot overwrite.

Desktop can show recipe discovery alongside the plan. Pointer dragging may be a shortcut; buttons and date/slot selection remain complete alternatives. Planning several meals must not imply that each independently green recipe has reserved the same stock; use the aggregate grocery review for combined coverage.

Recipe authoring remains complete on its own page: name, description, base servings, ordered ingredients, optional/unspecified amounts, notes and ordered steps. Support reordering through accessible controls as well as optional dragging. Preserve recipe and review deletion rules.

Optional preparation time, photos and personal favourites improve browsing but need actual data fields/storage. Quick-time filters and favourite filters ship only with their corresponding data and actions. Typographic recipe cards remain useful without photos. A preparation-time value is never inferred from a recipe name.

Cooking provides ingredients/steps views, readable instructions, progress and optional screen wake lock where supported. It does not automatically consume stock. A future post-cooking review can collect actual consumption without guessing unit conversions.

### Today and tasks

Today surfaces planned meals for the day, including lunch and breakfast, tasks relevant to the member, use-first stock and shopping. Keep a clear route to the complete lists. Avoid arbitrary reminders, fabricated urgency or a fixed dinner-only hero.

The full task feature retains assignees, due dates, statuses and recurrence controls. Task details and recurrence editing become contextual; recurring schedules and completed/cancelled items retain dedicated accessible views. Keep the current “next occurrence only” semantics.

### First use, errors and recovery

Provide explicit loading, empty, no-match, permission-denied, save-failed, stale-edit and offline states. A failed amount save retains the sheet draft. An empty catalogue never forces a detour before creating a first recipe ingredient or inventory item. Avoid temporary toast-only validation and destructive actions with ambiguous effects.

![Planning lunch, dinner and breakfast](screenshots/05-breakfast-lunch-dinner.jpg)

## 7. Implementation sequence

All items below are planned work, not completed implementation. Phases are ordered to establish shared semantics before dependent UI behaviour.

### Phase 1 — Foundations and complete navigation

- [ ] Replace the eight-item mobile scroller with four stable destinations and the household menu.
- [ ] Map all current routes/actions using the capability table above before hiding any existing navigation.
- [ ] Build accessible BottomSheet, focused amount editor, item-action menu, search/quick-add and inline-feedback primitives.
- [ ] Establish type, spacing, colour, safe-area and touch-target tokens; support small viewports, large text and desktop layouts.
- [ ] Create a scenario fixture set with bananas in pieces, recipe demand in grams, partial compatible stock, separate batches, all meal slots and multiple lists.

Primary areas: `app/src/components/layout/`, `app/src/components/ui/`, `app/src/styles.css`, route components. The discarded Sheet implementation is not assumed to exist.

Exit: every existing feature remains reachable; sheets support keyboard, focus restoration and mobile Back; no page-wide edit form is needed for a small contextual edit.

### Phase 2 — Shared quantity semantics and reviewed groceries

- [ ] Extract/reuse unit-dimension arithmetic from grocery calculations in a shared domain module.
- [ ] Return structured ingredient availability with state, required quantity, comparable coverage, non-comparable stock and exclusion reasons.
- [ ] Implement recipe summary counts without hiding uncertainty, including repeated ingredients and date/serving context.
- [ ] Extend grocery preview/apply with structured uncertain-row decisions, fresh-preview validation and duplicate-application protection.
- [ ] Keep browser and MCP outcomes equivalent; expose useful structured evidence to both.

Primary areas: `features/products/`, `features/recipes/`, `features/shopping/grocery-service.ts`, schemas and MCP handlers. Add focused unit tests here: this calculation is genuinely consequential.

Exit: the banana scenario is Possibly at home; `kg ↔ g` works; incompatible quantities are never subtracted; uncertain rows cannot be silently added or suppressed.

### Phase 3 — At home workflow

- [ ] Replace the shared add/edit form with content-first inventory and separate add, amount and details sheets.
- [ ] Implement explicit amount commits, unit-change rules, zero/used-all, Buy again, expiry/note editing, batch selection and removal.
- [ ] Preserve list position; retain failed drafts; handle stale stock revisions without lost updates.
- [ ] Add search and Use first grouping without inventing expiry dates or merging incompatible quantities.

Primary areas: `features/inventory/`, its service/schema/query functions and inventory route.

Exit: an amount can be corrected entirely in its sheet with no page scroll or unrelated form; cancelling produces no mutation.

### Phase 4 — Shop, reliable transfers and offline checks

- [ ] Make the selected list the main screen; add quick entry and local item sheets; preserve custom list operations.
- [ ] Stabilise item order, implement reversible check/uncheck and remove all Shop Undo UI.
- [ ] Implement transaction-backed multi-item put-away with durable receipts and unique source-item transfer records.
- [ ] Add Recently put away and exact inventory links; retain receipt history when source lists or inventory entries are removed.
- [ ] Add scoped persistent offline check queues, conflict reconciliation and honest connectivity states. Gate put-away until reconciled.

Primary areas: `features/shopping/`, `features/inventory/`, domain service functions, `server/db/schema.ts`, MCP shopping/inventory handlers and offline client support.

Exit: repeat or concurrent transfers never duplicate inventory; purchasing pieces against grams records the actual pieces; unchecked items remain on the list.

### Phase 5 — Recipe discovery, cooking and all-meal planning

- [ ] Move recipe authoring to dedicated views and make browsing/search the default.
- [ ] Show the shared availability evidence in recipe cards/detail; introduce reviewed ingredient-to-shopping actions.
- [ ] Build mobile day agenda and explicit date/slot/servings sheet; preserve breakfast/lunch/dinner and occupied-slot checks.
- [ ] Build desktop plan-plus-recipes workspace and a focused cooking view with no automatic stock consumption.
- [ ] Add optional time/photo/favourite support with real schema/storage and user actions if included in this release; otherwise omit the corresponding filters and affordances.

Primary areas: `features/recipes/`, `features/meal-plan/`, `features/shopping/grocery-builder.tsx`, route components and applicable domain schemas.

Exit: lunch can be planned directly from a recipe or calendar slot; missing and uncertain ingredients are visible before groceries are added.

### Phase 6 — Today, tasks and maintenance refinement

- [ ] Replace the workspace directory with useful day-specific content and links to the full features.
- [ ] Rework task completion, task details and recurrence management around their current semantics.
- [ ] Finish product Active/Archived views, contextual creation, archive/restore, permitted deletion and references feedback.
- [ ] Keep integration access, household switching and account operations complete.
- [ ] Finish recipe reviews and all non-happy-path states.

Exit: complete the preservation matrix by exercising each existing action through its new destination.

### Phase 7 — Verification and release preparation

- [ ] Exercise the acceptance journeys below on mobile and desktop.
- [ ] Update `specifications.md`, architecture documentation and MCP contracts to describe implemented behaviour, not the old CRUD layout.
- [ ] Run the complete project suite with **`pnpm test` outside the sandbox**, as required by `AGENTS.md`.
- [ ] Run applicable lint/build/release checks after the implementation, and inspect the final rendered screens on real target mobile browsers.

No compatibility layers or new migrations are part of this plan. Since the application is not deployed, required model changes belong in the canonical schema, initial database definition and disposable test/demo fixtures. Do not build a staged compatibility rollout. The plan itself does not alter any database or application code.

## 8. Acceptance journeys and valuable tests

| Journey | Expected result |
| --- | --- |
| Inventory: tap 6 eggs, change to 4, Save | Bottom sheet closes; row shows 4; list position is retained |
| Inventory: change draft, Cancel | No write and the original amount remains |
| Inventory: pieces → grams | Amount must be re-entered as a measurement; `3 pcs` never silently becomes `3 g` |
| Inventory: failed/stale save | Draft stays visible; retry or resolve the newer value without losing someone else’s change |
| Recipe: need 300 g bananas, have 3 pcs | Possibly at home with both quantities visible |
| Recipe: need 300 g, have 100 g + 3 pcs | Possibly at home, showing both stock entries; no assumed 200 g shortfall |
| Recipe: need 200 g, have 0.5 kg | At home after a valid same-dimension conversion |
| Recipe: one missing and one uncertain ingredient | Both counts appear in browsing and detail |
| Recipe: optional/unspecified/expired or failed availability query | Honest exclusion/manual-review/unavailable state; no false green or invented amount |
| Plan lunch beside dinner | Both persist in separate slots; breakfast remains supported |
| Move a meal into an occupied slot | Current meal is shown and explicit replacement is required |
| Grocery preview changes before Apply | Old decision cannot apply; rebuild/review with current data |
| Apply the same reviewed plan twice | No duplicate additions, including manual incompatible-unit decisions |
| Shop: check, then uncheck | Same row stays under the thumb; no Undo UI |
| Shop: offline check, reload, reconnect | Desired state survives; queue reconciles once within the correct household |
| Put away 3 pcs bought against 300 g demand | Exactly 3 pcs enter inventory; no conversion and no duplicate transfer |
| Put-away retry / concurrent household transfer | One transfer per source item; atomic results and useful conflict feedback |
| Remove transferred inventory or its source list, then retry | Receipt still prevents repeat transfer |
| Product maintenance | Add/edit/archive/restore work; referenced deletion is refused with an explanation |
| Tasks/reviews/MCP/households | Existing capabilities and household isolation remain equivalent |

Use unit tests for the shared quantity decisions, aggregation and conversion boundary cases. Use service/integration tests for idempotency, atomicity, stale previews and concurrent writes. Extend the existing Playwright journeys for inventory, shopping, grocery-builder, recipes, meal-plan, products, todos and household access. Do not add unit tests that merely mirror static markup or styling.

Responsive checks: 320px and 375px mobile widths, a short viewport with the virtual keyboard open, landscape, 200% text zoom, desktop, touch and keyboard navigation. Verify fixed bottom navigation and sheet actions do not cover content; all actions work without swipes, dragging or hover. Static mockup captures cannot verify actual virtual-keyboard or touch behaviour.

## 9. Optional follow-ups after the core redesign

The fridge sweep, coarse Enough/Low/Out stock, aisle grouping, barcode/receipt capture, richer meal recommendations and post-cooking stock deduction are separate enhancements. They are not prerequisites for fixing the current workflows. In particular, coarse stock must not enter exact grocery arithmetic, and any post-cooking deduction must use reviewed actual quantities.

## 10. Screenshot and source verification

The screenshots were captured from the local `screens.html` review document using the browser. Each mobile layout is 375px wide; the complete boards are displayed at 85% scale to fit the captures. Long screens are shown at full content height so controls are not cropped. The target implementation uses scrolling pages, reachable fixed actions and keyboard-aware sheets rather than expanding the device viewport.

All 14 boards were rendered and checked for horizontal overflow and clipped foreground content. The source JavaScript was syntax checked. This is design-document validation; the application test suite was not run because no implementation was changed.

See the [complete annotated gallery](SCREENS.md) for every state, including maintenance details, error recovery, recipe editing/cooking, task/review management and the desktop workspace.
