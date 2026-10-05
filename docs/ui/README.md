# UI gallery

These are reference screenshots captured with local demo data. For the current
UI, run the app. To populate the demo, start it and run in a second terminal
(adjust the base URL to match Vite):

```sh
pnpm --filter app seed:ui-demo -- --base-url http://localhost:5173
pnpm --dir e2e exec node capture-gallery.mjs
```

The capture script writes all gallery images in this directory using the seeded
local demo data.

## Today and At home

![Today](implemented/01-today-mobile.jpg)
![At home](implemented/03-at-home-mobile.jpg)
![Quantity sheet](implemented/04-quantity-sheet-mobile.jpg)

## Meals

![Recipe browsing](implemented/02-recipes-mobile.jpg)
![Recipe details](implemented/05-recipe-detail-mobile.jpg)
![Ingredient availability](implemented/11-ingredient-availability-mobile.jpg)
![Planning lunch](implemented/06-plan-lunch-mobile.jpg)
![Meal agenda](implemented/09-meal-agenda-mobile.jpg)
![Desktop planner](implemented/10-meals-desktop.jpg)

## Shop

![Shopping list](implemented/07-shop-mobile.jpg)
![Put-away](implemented/08-put-away-mobile.jpg)
