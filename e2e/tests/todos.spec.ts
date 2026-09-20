import { expect, test } from "@playwright/test";
import { callTool, toolData } from "./helpers/mcp";

test("todos share assignment, filters, ordering, and status changes across MCP and browser", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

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
  await expect(page.getByRole("heading", { name: "Tasks", level: 1, exact: true })).toBeVisible();
  await expect(page.getByText("Todo acceptance undated", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Complete Todo acceptance Jan" }).click();
  await expect(page.getByRole("button", { name: "Complete Todo acceptance Jan" })).toHaveCount(0);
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
  await page
    .getByRole("textbox", { name: "Task", exact: true })
    .fill("Todo acceptance undated edited");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Todo acceptance undated edited", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Edit Todo acceptance Lena" }).click();
  await page.getByRole("dialog").getByRole("combobox", { name: "Status", exact: true }).click();
  await page.getByRole("option", { name: "Cancelled", exact: true }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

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

  await page.getByRole("button", { name: "Edit Todo acceptance undated edited" }).click();
  await page.getByRole("button", { name: "Remove task", exact: true }).click();
  await page
    .getByRole("alertdialog", { name: "Remove task?" })
    .getByRole("button", { name: "Remove", exact: true })
    .click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await expect(page.getByRole("dialog")).toBeHidden();
  const afterDelete = toolData<{ todos: Array<{ id: number }> }>(
    await callTool(page.request, "list_todos", {}),
  );
  expect(afterDelete.todos.map((todo) => todo.id)).not.toContain(undated.id);
});

test("recurring todos skip missed dates and advance exactly once", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Username").fill("jan");
  await page.getByLabel("Password").fill("jan-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

  const title = "Recurring acceptance daily";
  const recurrence = toolData<{
    id: number;
    active: boolean;
    next_todo_id: number | null;
    next_occurrence_date: string | null;
  }>(
    await callTool(page.request, "create_todo_recurrence", {
      title,
      start_date: "2099-01-01",
      frequency: "DAILY",
      interval: 2,
      end_date: "2099-01-10",
    }),
  );
  expect(recurrence).toMatchObject({
    active: true,
    next_occurrence_date: "2099-01-01",
  });
  expect(recurrence.next_todo_id).toEqual(expect.any(Number));

  await page.goto("/app/todos");
  const todoList = page.getByRole("region", { name: "Tasks" });
  await expect(todoList.getByText(title, { exact: true })).toBeVisible();
  await todoList.getByRole("button", { name: `Complete ${title}` }).click();
  await expect(todoList.getByRole("button", { name: `Complete ${title}` })).toHaveCount(1);
  await expect(todoList.getByText("Due Jan 3, 2099", { exact: false })).toBeVisible();

  const advanced = toolData<{
    active: boolean;
    next_todo_id: number | null;
    next_occurrence_date: string | null;
  }>(await callTool(page.request, "get_todo_recurrence", { todo_id: recurrence.id }));
  expect(advanced).toMatchObject({
    active: true,
    next_occurrence_date: "2099-01-03",
  });
  expect(advanced.next_todo_id).toEqual(expect.any(Number));
  expect(advanced.next_todo_id).not.toBe(recurrence.next_todo_id);

  const editedDefinition = toolData<{
    active: boolean;
    next_occurrence_date: string | null;
    next_todo_id: number | null;
  }>(
    await callTool(page.request, "update_todo_recurrence", {
      todo_id: recurrence.id,
      title,
    }),
  );
  expect(editedDefinition).toMatchObject({
    active: true,
    next_occurrence_date: advanced.next_occurrence_date,
  });
  expect(editedDefinition.next_todo_id).toBe(advanced.next_todo_id);

  const paused = toolData<{ active: boolean; next_todo_id: number | null }>(
    await callTool(page.request, "update_todo_recurrence", {
      todo_id: recurrence.id,
      active: false,
    }),
  );
  expect(paused).toMatchObject({ active: false, next_todo_id: null });

  const resumed = toolData<{
    active: boolean;
    next_occurrence_date: string | null;
    next_todo_id: number | null;
  }>(
    await callTool(page.request, "update_todo_recurrence", {
      todo_id: recurrence.id,
      active: true,
    }),
  );
  expect(resumed).toMatchObject({
    active: true,
    next_occurrence_date: advanced.next_occurrence_date,
  });
  expect(resumed.next_todo_id).toEqual(expect.any(Number));
  expect(resumed.next_todo_id).not.toBe(advanced.next_todo_id);

  await callTool(page.request, "update_todo", {
    todo_id: recurrence.next_todo_id,
    status: "open",
  });
  const reopenedTodos = toolData<{
    todos: Array<{ id: number; recurrence_id: number | null; status: string }>;
  }>(await callTool(page.request, "list_todos", { status_filter: "open" }));
  const reopenedRecurrenceTodos = reopenedTodos.todos.filter(
    (todo) => todo.recurrence_id === recurrence.id,
  );
  expect(reopenedRecurrenceTodos).toHaveLength(1);
  expect(reopenedRecurrenceTodos[0]?.id).toBe(recurrence.next_todo_id);

  await callTool(page.request, "complete_todo", { todo_id: recurrence.next_todo_id });
  const reAdvanced = toolData<{
    active: boolean;
    next_todo_id: number | null;
    next_occurrence_date: string | null;
  }>(await callTool(page.request, "get_todo_recurrence", { todo_id: recurrence.id }));
  expect(reAdvanced).toMatchObject({
    active: true,
    next_occurrence_date: advanced.next_occurrence_date,
  });
  expect(reAdvanced.next_todo_id).toEqual(expect.any(Number));
  expect(reAdvanced.next_todo_id).not.toBe(recurrence.next_todo_id);

  await callTool(page.request, "complete_todo", { todo_id: recurrence.next_todo_id });
  const idempotent = toolData<{ next_todo_id: number | null; next_occurrence_date: string | null }>(
    await callTool(page.request, "get_todo_recurrence", { todo_id: recurrence.id }),
  );
  expect(idempotent).toEqual(reAdvanced);

  const weekly = toolData<{
    id: number;
    next_todo_id: number | null;
    next_occurrence_date: string | null;
  }>(
    await callTool(page.request, "create_todo_recurrence", {
      title: "Recurring acceptance weekly",
      start_date: "2099-01-01",
      frequency: "WEEKLY",
      interval: 1,
      weekdays: ["MO", "WE"],
      end_date: "2099-01-31",
    }),
  );
  expect(weekly.next_occurrence_date).toBe("2099-01-05");
  await callTool(page.request, "complete_todo", { todo_id: weekly.next_todo_id });
  const weeklyAdvanced = toolData<{ next_occurrence_date: string | null }>(
    await callTool(page.request, "get_todo_recurrence", { todo_id: weekly.id }),
  );
  expect(weeklyAdvanced.next_occurrence_date).toBe("2099-01-07");

  const finite = toolData<{
    id: number;
    next_todo_id: number | null;
    next_occurrence_date: string | null;
  }>(
    await callTool(page.request, "create_todo_recurrence", {
      title: "Recurring acceptance ending",
      start_date: "2099-02-01",
      frequency: "DAILY",
      interval: 1,
      end_date: "2099-02-02",
    }),
  );
  await callTool(page.request, "cancel_todo", { todo_id: finite.next_todo_id });
  const finalOccurrence = toolData<{
    active: boolean;
    next_occurrence_date: string | null;
    next_todo_id: number | null;
  }>(await callTool(page.request, "get_todo_recurrence", { todo_id: finite.id }));
  expect(finalOccurrence).toMatchObject({
    active: true,
    next_occurrence_date: "2099-02-02",
  });

  await callTool(page.request, "cancel_todo", { todo_id: finalOccurrence.next_todo_id });
  const ended = toolData<{ active: boolean; next_occurrence_date: string | null }>(
    await callTool(page.request, "get_todo_recurrence", { todo_id: finite.id }),
  );
  expect(ended).toMatchObject({ active: false, next_occurrence_date: null });

  const deletable = toolData<{
    id: number;
    next_todo_id: number;
    next_occurrence_date: string;
  }>(
    await callTool(page.request, "create_todo_recurrence", {
      title: "Recurring acceptance deletion",
      start_date: "2099-03-01",
      frequency: "DAILY",
      interval: 1,
      end_date: "2099-03-03",
    }),
  );
  await callTool(page.request, "delete_todo", { todo_id: deletable.next_todo_id });
  const afterOccurrenceDelete = toolData<{
    active: boolean;
    next_todo_id: number | null;
    next_occurrence_date: string | null;
  }>(await callTool(page.request, "get_todo_recurrence", { todo_id: deletable.id }));
  expect(afterOccurrenceDelete).toMatchObject({
    active: true,
    next_occurrence_date: "2099-03-02",
  });
  expect(afterOccurrenceDelete.next_todo_id).toEqual(expect.any(Number));
  expect(afterOccurrenceDelete.next_todo_id).not.toBe(deletable.next_todo_id);

  await callTool(page.request, "delete_todo_recurrence", { todo_id: recurrence.id });
  await callTool(page.request, "delete_todo_recurrence", { todo_id: weekly.id });
  await callTool(page.request, "delete_todo_recurrence", { todo_id: finite.id });
  await callTool(page.request, "delete_todo_recurrence", { todo_id: deletable.id });
});
