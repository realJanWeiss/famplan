import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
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
  type TodoInput,
  type TodoRecurrenceInput,
} from "../../features/todos/service";
import type { SessionContext } from "../context";
import {
  additiveAnnotations,
  mutationAnnotations,
  readOnlyAnnotations,
  registerHouseholdTool,
  toolResult,
} from "./shared";

const todoID = z.object({ todo_id: z.number().int().positive() });
const todoStatus = z.enum(["open", "completed", "cancelled"]);
const todoCreateInput = z.object({
  title: z.string(),
  assignee_member_id: z.number().int().positive().nullable().default(null),
  due_date: z.string().nullable().default(null),
  status: todoStatus.default("open"),
});
const recurrenceFrequency = z.enum(["DAILY", "WEEKLY"]);
const recurrenceWeekday = z.enum(["MO", "TU", "WE", "TH", "FR", "SA", "SU"]);
const recurrenceCreateInput = z.object({
  title: z.string(),
  default_assignee_member_id: z.number().int().positive().nullable().default(null),
  start_date: z.string(),
  frequency: recurrenceFrequency.default("WEEKLY"),
  interval: z.number().int().positive().default(1),
  weekdays: z.array(recurrenceWeekday).default([]),
  end_date: z.string().nullable().default(null),
  active: z.boolean().default(true),
});

export function registerTodoTools(server: McpServer, context: SessionContext) {
  registerHouseholdTool(
    server,
    context,
    "list_todo_assignees",
    {
      annotations: readOnlyAnnotations,
      description: "List members who can be assigned todos in the specified household.",
    },
    async (ctx) => toolResult(await listTodoAssignees(ctx)),
  );

  registerHouseholdTool(
    server,
    context,
    "list_todos",
    {
      annotations: readOnlyAnnotations,
      description: "List household todos, optionally filtered by assignee and status.",
      inputSchema: {
        assignee_filter: z.enum(["all", "assigned", "unassigned"]).default("all"),
        status_filter: z.enum(["all", "open", "completed", "cancelled"]).default("all"),
      },
    },
    async (ctx, { assignee_filter, status_filter }) =>
      toolResult(
        await listTodos(ctx, {
          assignee_filter,
          status_filter,
        }),
      ),
  );

  registerHouseholdTool(
    server,
    context,
    "list_todo_recurrences",
    {
      annotations: readOnlyAnnotations,
      description: "List recurring todo definitions in the specified household.",
    },
    async (ctx) => toolResult(await listTodoRecurrences(ctx)),
  );

  registerHouseholdTool(
    server,
    context,
    "get_todo_recurrence",
    {
      annotations: readOnlyAnnotations,
      description: "Get one recurring todo definition by ID.",
      inputSchema: todoID,
    },
    async (ctx, { todo_id }) => toolResult(await getTodoRecurrence(ctx, todo_id)),
  );

  registerHouseholdTool(
    server,
    context,
    "create_todo_recurrence",
    {
      annotations: additiveAnnotations,
      description:
        "Create a recurring todo. It materializes only the next daily or weekly occurrence.",
      inputSchema: recurrenceCreateInput,
    },
    async (ctx, input) => {
      const recurrence: TodoRecurrenceInput = {
        title: input.title,
        default_assignee_member_id: input.default_assignee_member_id,
        start_date: input.start_date,
        frequency: input.frequency,
        interval: input.interval,
        weekdays: input.weekdays,
        end_date: input.end_date,
        active: input.active,
      };
      return toolResult(await createTodoRecurrence(ctx, recurrence));
    },
  );

  registerHouseholdTool(
    server,
    context,
    "update_todo_recurrence",
    {
      annotations: mutationAnnotations,
      description: "Update a recurring todo definition and its open occurrence.",
      inputSchema: todoID.extend({
        title: z.string().optional(),
        default_assignee_member_id: z.number().int().positive().nullable().optional(),
        start_date: z.string().optional(),
        frequency: recurrenceFrequency.optional(),
        interval: z.number().int().positive().optional(),
        weekdays: z.array(recurrenceWeekday).optional(),
        end_date: z.string().nullable().optional(),
        active: z.boolean().optional(),
      }),
    },
    async (ctx, input) => {
      const current = await getTodoRecurrence(ctx, input.todo_id);
      return toolResult(
        await updateTodoRecurrence(ctx, input.todo_id, {
          title: input.title ?? current.title,
          default_assignee_member_id:
            input.default_assignee_member_id === undefined
              ? current.default_assignee_member_id
              : input.default_assignee_member_id,
          start_date: input.start_date ?? current.start_date,
          frequency: input.frequency ?? current.frequency,
          interval: input.interval ?? current.interval,
          weekdays: input.weekdays ?? current.weekdays,
          end_date: input.end_date === undefined ? current.end_date : input.end_date,
          active: input.active === undefined ? current.active : input.active,
        }),
      );
    },
  );

  registerHouseholdTool(
    server,
    context,
    "delete_todo_recurrence",
    {
      annotations: mutationAnnotations,
      description: "Delete a recurring todo definition and its materialized occurrence.",
      inputSchema: todoID,
    },
    async (ctx, { todo_id }) => {
      await deleteTodoRecurrence(ctx, todo_id);
      return toolResult({ deleted: true, todo_id });
    },
  );

  registerHouseholdTool(
    server,
    context,
    "get_todo",
    {
      annotations: readOnlyAnnotations,
      description: "Get one todo from the specified household by ID.",
      inputSchema: todoID,
    },
    async (ctx, { todo_id }) => toolResult(await getTodo(ctx, todo_id)),
  );

  registerHouseholdTool(
    server,
    context,
    "create_todo",
    {
      annotations: additiveAnnotations,
      description: "Create a household todo with an optional assignee and due date.",
      inputSchema: todoCreateInput,
    },
    async (ctx, input) =>
      toolResult(
        await createTodo(ctx, {
          title: input.title,
          assignee_member_id: input.assignee_member_id,
          due_date: input.due_date,
          status: input.status,
        }),
      ),
  );

  registerHouseholdTool(
    server,
    context,
    "update_todo",
    {
      annotations: mutationAnnotations,
      description: "Update supplied fields of a household todo.",
      inputSchema: todoID.extend({
        title: z.string().optional(),
        assignee_member_id: z.number().int().positive().nullable().optional(),
        due_date: z.string().nullable().optional(),
        status: todoStatus.optional(),
      }),
    },
    async (ctx, input) => {
      const current = await getTodo(ctx, input.todo_id);
      const fullInput: TodoInput = {
        title: input.title ?? current.title,
        assignee_member_id:
          input.assignee_member_id === undefined
            ? current.assignee_member_id
            : input.assignee_member_id,
        due_date: input.due_date === undefined ? current.due_date : input.due_date,
        status: input.status ?? current.status,
      };
      return toolResult(await updateTodo(ctx, current.id, fullInput));
    },
  );

  registerHouseholdTool(
    server,
    context,
    "complete_todo",
    {
      annotations: mutationAnnotations,
      description: "Mark a household todo completed and record the completing member.",
      inputSchema: todoID,
    },
    async (ctx, { todo_id }) => toolResult(await updateTodoStatus(ctx, todo_id, "completed")),
  );

  registerHouseholdTool(
    server,
    context,
    "cancel_todo",
    {
      annotations: mutationAnnotations,
      description: "Cancel a household todo while keeping its record.",
      inputSchema: todoID,
    },
    async (ctx, { todo_id }) => toolResult(await updateTodoStatus(ctx, todo_id, "cancelled")),
  );

  registerHouseholdTool(
    server,
    context,
    "delete_todo",
    {
      annotations: mutationAnnotations,
      description: "Delete a household todo.",
      inputSchema: todoID,
    },
    async (ctx, { todo_id }) => {
      await deleteTodo(ctx, todo_id);
      return toolResult({ deleted: true, todo_id });
    },
  );
}
