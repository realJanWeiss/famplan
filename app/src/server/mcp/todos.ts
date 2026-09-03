import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  createTodo,
  deleteTodo,
  getTodo,
  listTodoAssignees,
  listTodos,
  updateTodo,
  updateTodoStatus,
  type TodoInput,
} from "../../features/todos/service";
import type { AppContext } from "../context";
import { registerTool, toolResult } from "./shared";

const todoID = z.object({ todo_id: z.number().int().positive() });
const todoStatus = z.enum(["open", "completed", "cancelled"]);
const todoCreateInput = z.object({
  title: z.string(),
  assignee_member_id: z.number().int().positive().nullable().default(null),
  due_date: z.string().nullable().default(null),
  status: todoStatus.default("open"),
});

export function registerTodoTools(server: McpServer, ctx: AppContext) {
  registerTool(
    server,
    "list_todo_assignees",
    { description: "List members who can be assigned todos in the authenticated household." },
    async () => toolResult(await listTodoAssignees(ctx)),
  );

  registerTool(
    server,
    "list_todos",
    {
      description: "List household todos, optionally filtered by assignee and status.",
      inputSchema: {
        assignee_filter: z.enum(["all", "assigned", "unassigned"]).default("all"),
        status_filter: z.enum(["all", "open", "completed", "cancelled"]).default("all"),
      },
    },
    async ({ assignee_filter, status_filter }) =>
      toolResult(
        await listTodos(ctx, {
          assignee_filter,
          status_filter,
        }),
      ),
  );

  registerTool(
    server,
    "get_todo",
    {
      description: "Get one todo from the authenticated household by ID.",
      inputSchema: todoID,
    },
    async ({ todo_id }) => toolResult(await getTodo(ctx, todo_id)),
  );

  registerTool(
    server,
    "create_todo",
    {
      description: "Create a household todo with an optional assignee and due date.",
      inputSchema: todoCreateInput,
    },
    async (input) =>
      toolResult(
        await createTodo(ctx, {
          title: input.title,
          assignee_member_id: input.assignee_member_id,
          due_date: input.due_date,
          status: input.status,
        }),
      ),
  );

  registerTool(
    server,
    "update_todo",
    {
      description: "Update supplied fields of a household todo.",
      inputSchema: todoID.extend({
        title: z.string().optional(),
        assignee_member_id: z.number().int().positive().nullable().optional(),
        due_date: z.string().nullable().optional(),
        status: todoStatus.optional(),
      }),
    },
    async (input) => {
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

  registerTool(
    server,
    "complete_todo",
    {
      description: "Mark a household todo completed and record the completing member.",
      inputSchema: todoID,
    },
    async ({ todo_id }) => toolResult(await updateTodoStatus(ctx, todo_id, "completed")),
  );

  registerTool(
    server,
    "cancel_todo",
    {
      description: "Cancel a household todo while keeping its record.",
      inputSchema: todoID,
    },
    async ({ todo_id }) => toolResult(await updateTodoStatus(ctx, todo_id, "cancelled")),
  );

  registerTool(
    server,
    "delete_todo",
    {
      description: "Delete a household todo.",
      inputSchema: todoID,
    },
    async ({ todo_id }) => {
      await deleteTodo(ctx, todo_id);
      return toolResult({ deleted: true, todo_id });
    },
  );
}
