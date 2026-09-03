import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";

test("todos share assignment, filters, ordering, and status changes across MCP and browser", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Good to see you, Jan." })).toBeVisible();

  const household = toolData<{
    members: Array<{ id: number; username: string; display_name: string }>;
  }>(await callTool(page.request, "household", {}));
  const jan = household.members.find((member) => member.username === "jan");
  const lena = household.members.find((member) => member.username === "lena");
  expect(jan).toBeDefined();
  expect(lena).toBeDefined();

  const undated = toolData<{ id: number }>(
    await callTool(page.request, "create_todo", { title: "Todo acceptance undated" }),
  );
  const assignedToLena = toolData<{ id: number }>(
    await callTool(page.request, "create_todo", {
      title: "Todo acceptance Lena",
      assignee_member_id: lena!.id,
      due_date: "2026-09-10",
    }),
  );
  const assignedToJan = toolData<{ id: number }>(
    await callTool(page.request, "create_todo", {
      title: "Todo acceptance Jan",
      assignee_member_id: jan!.id,
      due_date: "2026-09-09",
    }),
  );

  const allTodos = toolData<{ todos: Array<{ id: number; title: string }> }>(
    await callTool(page.request, "list_todos", {}),
  );
  expect(allTodos.todos.slice(0, 3).map((todo) => todo.title)).toEqual([
    "Todo acceptance undated",
    "Todo acceptance Jan",
    "Todo acceptance Lena",
  ]);

  const assigned = toolData<{ todos: Array<{ id: number }> }>(
    await callTool(page.request, "list_todos", { assignee_filter: "assigned" }),
  );
  expect(assigned.todos.map((todo) => todo.id)).toContain(assignedToJan.id);
  expect(assigned.todos.map((todo) => todo.id)).not.toContain(assignedToLena.id);

  const unassigned = toolData<{ todos: Array<{ id: number }> }>(
    await callTool(page.request, "list_todos", { assignee_filter: "unassigned" }),
  );
  expect(unassigned.todos.map((todo) => todo.id)).toContain(undated.id);

  await page.goto("/app/todos");
  await expect(page.getByRole("heading", { name: "Todos", level: 1, exact: true })).toBeVisible();
  await expect(page.getByText("Todo acceptance undated", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Complete Todo acceptance Jan" }).click();
  await expect(page.getByRole("button", { name: "Reopen Todo acceptance Jan" })).toBeVisible();
  const completed = toolData<{
    id: number;
    status: string;
    completed_at: string | null;
    completed_by_member_id: number | null;
  }>(await callTool(page.request, "get_todo", { todo_id: assignedToJan.id }));
  expect(completed).toMatchObject({
    id: assignedToJan.id,
    status: "completed",
    completed_by_member_id: jan!.id,
  });
  expect(completed.completed_at).toEqual(expect.any(String));

  await page.getByRole("button", { name: "Edit Todo acceptance undated" }).click();
  await page.getByRole("textbox", { name: "Todo", exact: true }).fill("Todo acceptance undated edited");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Todo acceptance undated edited", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Cancel Todo acceptance Lena" }).click();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();

  const cancelled = toolData<{ status: string; completed_at: string | null }>(
    await callTool(page.request, "get_todo", { todo_id: assignedToLena.id }),
  );
  expect(cancelled).toMatchObject({ status: "cancelled", completed_at: null });

  const reopened = toolData<{ status: string; completed_at: string | null }>(
    await callTool(page.request, "update_todo", {
      todo_id: assignedToLena.id,
      status: "open",
    }),
  );
  expect(reopened).toMatchObject({ status: "open", completed_at: null });

  await callTool(page.request, "delete_todo", { todo_id: undated.id });
  const afterDelete = toolData<{ todos: Array<{ id: number }> }>(
    await callTool(page.request, "list_todos", {}),
  );
  expect(afterDelete.todos.map((todo) => todo.id)).not.toContain(undated.id);
});
