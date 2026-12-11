import { expect, test } from "@playwright/test";
import { signIn } from "./helpers/fixtures";

test("household owners can create a family member from Sharing", async ({ page, browser }) => {
  const username = `family_${crypto.randomUUID().slice(0, 8)}`;
  const password = "family-test-password";
  await signIn(page.request);
  await page.goto("/app/sharing");

  const panel = page.getByRole("region", { name: "Family accounts" });
  await expect(panel).toContainText("Famplan Family");
  await panel.getByLabel("Display name").fill("Family Account Test");
  await panel.getByLabel("Username").fill(username);
  await panel.getByLabel("Initial password").fill(password);
  await panel.getByRole("button", { name: "Create family account" }).click();
  await expect(panel.getByRole("status")).toHaveText("Family member account created.");
  await expect(panel.getByLabel("Initial password")).toHaveValue("");

  const memberContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    await signIn(memberContext.request, username, password);
    const memberPage = await memberContext.newPage();
    await memberPage.goto("/app/sharing");
    await expect(memberPage.getByRole("heading", { name: "Sharing", exact: true })).toBeVisible();
    await expect(memberPage.getByRole("heading", { name: "Family accounts" })).toHaveCount(0);
  } finally {
    await memberContext.close();
  }
});
