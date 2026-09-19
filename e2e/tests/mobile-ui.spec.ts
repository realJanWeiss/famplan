import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";

test.afterEach(async ({ page }) => {
  const result = toolData<{ todos: Array<{ id: number; title: string }> }>(
    await callTool(page.request, "list_todos", {}),
  );
  for (const todo of result.todos.filter((item) => item.title === "Mobile contextual task")) {
    await callTool(page.request, "delete_todo", { todo_id: todo.id });
  }
});

test("mobile task navigation, contextual forms and browser Back stay within reach", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  const navigation = page.getByRole("navigation", { name: "Household sections" });
  await expect(navigation.getByRole("link")).toHaveText(["Today", "Meals", "Shop", "At home"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  await page.getByRole("button", { name: "Household menu" }).click();
  await expect(page.getByRole("dialog", { name: "Your household" })).toBeVisible();
  await expect(page.getByLabel("Switch household")).toBeVisible();
  await page.getByRole("link", { name: "All tasks" }).click();
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  const add = page.getByRole("button", { name: "Add task", exact: true });
  await add.click();
  await page.getByRole("textbox", { name: "Task", exact: true }).fill("Mobile contextual task");
  const sheet = page.getByRole("dialog", { name: "Add a task" });
  await sheet.getByRole("button", { name: "Add task", exact: true }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole("button", { name: "Edit Mobile contextual task" }).click();
  await page.getByRole("textbox", { name: "Task", exact: true }).fill("An unsaved change");
  await page.goBack();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page).toHaveURL(/\/app\/todos$/);
  await expect(page.getByRole("button", { name: "Edit Mobile contextual task" })).toBeVisible();
  await page.getByRole("button", { name: "Edit Mobile contextual task" }).click();
  await expect(page.getByRole("textbox", { name: "Task", exact: true })).toHaveValue(
    "Mobile contextual task",
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
