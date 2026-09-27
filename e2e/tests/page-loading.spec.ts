import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";

test("intent loads product data before navigation and SSR includes the same data", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();
  const name = "Loader prefetch acceptance product";
  const product = toolData<{ id: number }>(
    await callTool(page.request, "create_product", { name }),
  );
  try {
    await page.getByRole("button", { name: "Household menu" }).click();
    const productsLink = page.getByRole("link", { name: "Products" });
    const prefetched = page.waitForResponse(async (response) => {
      if (!response.url().includes("/_serverFn/")) return false;
      return (await response.text()).includes(name);
    }, { timeout: 10_000 });
    await productsLink.hover();
    const response = await prefetched;
    expect(page.url()).not.toContain("/app/products");
    let duplicateRequests = 0;
    page.on("request", (request) => {
      if (request.url() === response.url()) duplicateRequests++;
    });
    await productsLink.click();
    await expect(page.getByText(name, { exact: true })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(duplicateRequests).toBe(0);

    const document = await page.request.get("/app/products");
    expect(document.status()).toBe(200);
    expect(await document.text()).toContain(name);
  } finally {
    toolData(await callTool(page.request, "delete_product", { product_id: product.id }));
  }
});
