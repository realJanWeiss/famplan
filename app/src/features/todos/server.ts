import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAppContext } from "../../server/context";
import {
  createTodo,
  deleteTodo,
  getTodo,
  listTodoAssignees,
  listTodos,
  updateTodo,
  updateTodoStatus,
} from "./service";

const todoID = z.object({ todoID: z.number().int().positive() });
const todoStatus = z.enum(["open", "completed", "cancelled"]);
const todoInput = z.object({
  title: z.string(),
  assigneeMemberID: z.number().int().positive().nullable(),
  dueDate: z.string().nullable(),
  status: todoStatus,
});

export const getTodos = createServerFn({ method: "GET" })
  .validator(
    z.object({
      assigneeFilter: z.enum(["all", "assigned", "unassigned"]).default("all"),
      statusFilter: z.enum(["all", "open", "completed", "cancelled"]).default("all"),
    }),
  )
  .handler(async ({ data }) =>
    listTodos(await getAppContext(), {
      assignee_filter: data.assigneeFilter,
      status_filter: data.statusFilter,
    }),
  );

export const getTodoAssignees = createServerFn({ method: "GET" }).handler(async () =>
  listTodoAssignees(await getAppContext()),
);

export const getTodoByID = createServerFn({ method: "GET" })
  .validator(todoID)
  .handler(async ({ data }) => getTodo(await getAppContext(), data.todoID));

export const addTodo = createServerFn({ method: "POST" })
  .validator(todoInput)
  .handler(async ({ data }) =>
    createTodo(await getAppContext(), {
      title: data.title,
      assignee_member_id: data.assigneeMemberID,
      due_date: data.dueDate,
      status: data.status,
    }),
  );

export const editTodo = createServerFn({ method: "POST" })
  .validator(todoID.extend(todoInput.shape))
  .handler(async ({ data }) => {
    const { todoID: id, ...input } = data;
    return updateTodo(await getAppContext(), id, {
      title: input.title,
      assignee_member_id: input.assigneeMemberID,
      due_date: input.dueDate,
      status: input.status,
    });
  });

export const setTodoStatus = createServerFn({ method: "POST" })
  .validator(todoID.extend({ status: todoStatus }))
  .handler(async ({ data }) => updateTodoStatus(await getAppContext(), data.todoID, data.status));

export const removeTodo = createServerFn({ method: "POST" })
  .validator(todoID)
  .handler(async ({ data }) => {
    await deleteTodo(await getAppContext(), data.todoID);
    return { deleted: true, todo_id: data.todoID };
  });
