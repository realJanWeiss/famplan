# Current UI

These images show the running application with disposable local demo data. To
recreate the data, start the app and run:

```sh
pnpm --filter app seed:ui-demo -- --base-url http://127.0.0.1:5173
```

## Today and At home

Today brings together planned meals, tasks, shopping and stock to use soon. At
home keeps separate inventory batches and opens quantity changes in a focused
sheet.

![Today](implemented/01-today-mobile.jpg)
![At home](implemented/03-at-home-mobile.jpg)
![Quantity sheet](implemented/04-quantity-sheet-mobile.jpg)

## Meals

Recipe browsing shows availability summaries. Planning supports breakfast,
lunch and dinner, and grocery preparation reviews uncertain quantities before
adding anything.

![Recipe browsing](implemented/02-recipes-mobile.jpg)
![Recipe details](implemented/05-recipe-detail-mobile.jpg)
![Ingredient availability](implemented/11-ingredient-availability-mobile.jpg)
![Planning lunch](implemented/06-plan-lunch-mobile.jpg)
![Meal agenda](implemented/09-meal-agenda-mobile.jpg)
![Desktop planner](implemented/10-meals-desktop.jpg)

## Shop

Shopping supports stable check and uncheck interactions, offline checks, and
put-away with the actual purchased amount and unit. Transferred entries link
back to inventory for corrections.

![Shopping list](implemented/07-shop-mobile.jpg)
![Put-away](implemented/08-put-away-mobile.jpg)
