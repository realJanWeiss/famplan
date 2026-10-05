import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const baseURL = "http://localhost:5173";
const out = new URL("../docs/ui/implemented/", import.meta.url).pathname;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1 });
await page.emulateMedia({ reducedMotion: "reduce" });
await page.addInitScript(() => {
  const style = document.createElement("style");
  style.textContent =
    "*, *::before, *::after { animation-duration: 0s !important; transition-duration: 0s !important; scroll-behavior: auto !important; }";
  document.documentElement.append(style);
});
const shot = async (name) => page.screenshot({ path: `${out}${name}`, type: "jpeg", quality: 90 });
const ready = async (heading) => page.getByRole("heading", { name: heading, exact: true }).waitFor();

await page.goto(baseURL);
if (await page.getByLabel("Username").isVisible()) {
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
}
await ready("Today");
await page.waitForTimeout(500);
await shot("01-today-mobile.jpg");

await page.setViewportSize({ width: 375, height: 812 });
await page.goto(`${baseURL}/app/recipes`);
await ready("Meals");
await page.getByRole("link", { name: "Banana pancakes", exact: true }).waitFor();
await shot("02-recipes-mobile.jpg");

await page.setViewportSize({ width: 360, height: 780 });
await page.goto(`${baseURL}/app/inventory`);
await ready("At home");
await page.getByText("Spinach", { exact: true }).waitFor();
await shot("03-at-home-mobile.jpg");
await page.setViewportSize({ width: 375, height: 812 });
await page.getByRole("button", { name: "Change Eggs amount" }).first().click();
await page.getByRole("dialog").waitFor();
await shot("04-quantity-sheet-mobile.jpg");
await page.getByRole("button", { name: "Close sheet" }).click();

await page.setViewportSize({ width: 360, height: 780 });
await page.goto(`${baseURL}/app/recipes`);
await page.getByRole("link", { name: "Banana pancakes", exact: true }).click();
await page.getByRole("heading", { name: "Banana pancakes", exact: true }).waitFor();
await shot("05-recipe-detail-mobile.jpg");

await page.setViewportSize({ width: 375, height: 812 });
await page.getByRole("button", { name: "Plan this meal", exact: true }).click();
await page.getByRole("dialog").waitFor();
await page.getByRole("combobox", { name: "Meal slot" }).click();
await page.getByRole("option", { name: "Lunch", exact: true }).click();
await shot("06-plan-lunch-mobile.jpg");
await page.getByRole("button", { name: "Close sheet" }).click();

await page.setViewportSize({ width: 360, height: 780 });
await page.goto(`${baseURL}/app/shopping`);
await ready("Shop");
await page.getByRole("button", { name: "Lists", exact: true }).click();
await page.getByRole("button", { name: "Weekend market", exact: true }).click();
const tomatoEditButtons = () => page.getByRole("button", { name: "Edit Tomatoes", exact: true });
while ((await tomatoEditButtons().count()) > 1) {
  await tomatoEditButtons().nth(1).click();
  await page.getByRole("button", { name: "Remove item", exact: true }).click();
}
const tomatoCheckbox = page.getByRole("checkbox", { name: "Check Tomatoes", exact: true });
if (await tomatoCheckbox.isVisible()) await tomatoCheckbox.check();
await page.getByRole("button", { name: "Put away", exact: true }).waitFor();
await page.waitForTimeout(250);
await shot("07-shop-mobile.jpg");
await page.setViewportSize({ width: 375, height: 812 });
await page.getByRole("button", { name: "Put away", exact: true }).click();
await page.getByRole("dialog").waitFor();
await page.getByRole("combobox", { name: "Bought unit" }).click();
await page.getByRole("option", { name: "Pieces (pcs)", exact: true }).click();
await page.getByLabel("Actually bought").fill("3");
await shot("08-put-away-mobile.jpg");
await page.getByRole("button", { name: "Close sheet" }).click();

await page.setViewportSize({ width: 360, height: 780 });
await page.goto(`${baseURL}/app/meal-plan`);
await ready("Meals");
await page.getByRole("heading", { name: "This week", exact: true }).waitFor();
await shot("09-meal-agenda-mobile.jpg");

await page.setViewportSize({ width: 1265, height: 889 });
await page.goto(`${baseURL}/app/meal-plan`);
await ready("Meals");
await page.getByRole("heading", { name: "This week", exact: true }).waitFor();
await shot("10-meals-desktop.jpg");

await page.setViewportSize({ width: 360, height: 780 });
await page.goto(`${baseURL}/app/recipes`);
await page.getByRole("link", { name: "Banana pancakes", exact: true }).click();
await page.getByRole("heading", { name: "Banana pancakes", exact: true }).waitFor();
const availability = page.getByRole("heading", { name: "What’s at home", exact: true });
await availability.evaluate((element) => element.scrollIntoView({ block: "start" }));
await page.waitForTimeout(250);
await shot("11-ingredient-availability-mobile.jpg");

await browser.close();
