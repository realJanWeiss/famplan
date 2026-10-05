import { expect, test as base, type APIRequestContext, type Page } from "@playwright/test";

export async function signIn(
  request: APIRequestContext,
  username = "jan",
  password = "jan-password",
) {
  const origin = new URL((await request.get("/api/health")).url()).origin;
  const response = await request.post("/api/auth/sign-in/username", {
    data: { username, password },
    headers: { Origin: origin },
  });
  await expect(response).toBeOK();
}

export async function openApp(page: Page) {
  await page.goto("/app");
  // SSR content can be visible before hydration. Wait for a working interaction
  // before allowing tests to navigate or change data.
  await page.getByRole("button", { name: "Household menu" }).click();
  await expect(page.getByRole("dialog", { name: "Your household" })).toBeVisible();
  await page.getByRole("button", { name: "Close sheet" }).click();
  await expect(page.getByRole("dialog", { name: "Your household" })).toBeHidden();
}

// Each test gets fresh browser and API contexts with the same authenticated state.
// Auth/OAuth scenarios import Playwright directly to exercise the real login flow.
export const test = base.extend({
  storageState: async ({ playwright, baseURL }, use) => {
    const request = await playwright.request.newContext({ baseURL });
    try {
      await signIn(request);
      await use(await request.storageState());
    } finally {
      await request.dispose();
    }
  },
  page: async ({ page }, use) => {
    await openApp(page);
    await use(page);
  },
});

export { expect };
