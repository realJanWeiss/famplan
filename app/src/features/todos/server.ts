import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAppContext } from "../../server/context";
import {
  createTodo,
  createTodoRecurrence,
  deleteTodo,
  deleteTodoRecurrence,
  getTodo,
  getTodoRecurrence,
  listTodoAssignees,
  listTodoRecurrences,
  listTodos,
  updateTodo,
  updateTodoRecurrence,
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
const recurrenceFrequency = z.enum(["DAILY", "WEEKLY"]);
const recurrenceWeekday = z.enum(["MO", "TU", "WE", "TH", "FR", "SA", "SU"]);
const recurrenceInput = z.object({
  title: z.string(),
  defaultAssigneeMemberID: z.number().int().positive().nullable(),
  startDate: z.string(),
  frequency: recurrenceFrequency,
  interval: z.number().int().positive(),
  weekdays: z.array(recurrenceWeekday),
  endDate: z.string().nullable(),
  active: z.boolean().optional(),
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

export const getTodoRecurrences = createServerFn({ method: "GET" }).handler(async () =>
  listTodoRecurrences(await getAppContext()),
);

export const getTodoRecurrenceByID = createServerFn({ method: "GET" })
  .validator(todoID)
  .handler(async ({ data }) => getTodoRecurrence(await getAppContext(), data.todoID));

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

export const addTodoRecurrence = createServerFn({ method: "POST" })
  .validator(recurrenceInput)
  .handler(async ({ data }) =>
    createTodoRecurrence(await getAppContext(), {
      title: data.title,
      default_assignee_member_id: data.defaultAssigneeMemberID,
      start_date: data.startDate,
      frequency: data.frequency,
      interval: data.interval,
      weekdays: data.weekdays,
      end_date: data.endDate,
      active: data.active,
    }),
  );

export const editTodoRecurrence = createServerFn({ method: "POST" })
  .validator(todoID.extend(recurrenceInput.shape))
  .handler(async ({ data }) => {
    const { todoID: id, ...input } = data;
    return updateTodoRecurrence(await getAppContext(), id, {
      title: input.title,
      default_assignee_member_id: input.defaultAssigneeMemberID,
      start_date: input.startDate,
      frequency: input.frequency,
      interval: input.interval,
      weekdays: input.weekdays,
      end_date: input.endDate,
      active: input.active,
    });
  });

export const removeTodoRecurrence = createServerFn({ method: "POST" })
  .validator(todoID)
  .handler(async ({ data }) => {
    await deleteTodoRecurrence(await getAppContext(), data.todoID);
    return { deleted: true, todo_id: data.todoID };
  });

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
