import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { AppContext } from "../../server/context";
import { AppError } from "../../server/context";
import { cleanName, iso } from "../../server/format";
import { householdMembers, todos, user } from "../../server/db/schema";

export const TODO_STATUSES = ["open", "completed", "cancelled"] as const;
export type TodoStatus = (typeof TODO_STATUSES)[number];

export const TODO_ASSIGNEE_FILTERS = ["all", "assigned", "unassigned"] as const;
export type TodoAssigneeFilter = (typeof TODO_ASSIGNEE_FILTERS)[number];

export type TodoInput = {
  title: string;
  assignee_member_id: number | null;
  due_date: string | null;
  status: TodoStatus;
};

export type TodoListInput = {
  assignee_filter?: string | null;
  status_filter?: string | null;
};

export type Todo = {
  id: number;
  household_id: number;
  recurrence_id: number | null;
  occurrence_date: string | null;
  title: string;
  assignee_member_id: number | null;
  assignee_name: string | null;
  due_date: string | null;
  status: TodoStatus;
  completed_at: string | null;
  completed_by_member_id: number | null;
  created_at: string;
  updated_at: string;
};

export type TodoAssignee = {
  id: number;
  household_id: number;
  user_id: string;
  username: string;
  display_name: string;
  role: string;
};

function normalizeStatus(value: string): TodoStatus {
  const status = value.trim().toLowerCase();
  if (!TODO_STATUSES.includes(status as TodoStatus)) {
    throw new AppError("BAD_REQUEST", "todo status must be open, completed, or cancelled");
  }
  return status as TodoStatus;
}

function normalizeAssigneeFilter(value: string | null | undefined): TodoAssigneeFilter {
  const filter = value?.trim().toLowerCase() || "all";
  if (!TODO_ASSIGNEE_FILTERS.includes(filter as TodoAssigneeFilter)) {
    throw new AppError("BAD_REQUEST", "assignee filter must be assigned, unassigned, or all");
  }
  return filter as TodoAssigneeFilter;
}

function normalizeStatusFilter(value: string | null | undefined): TodoStatus | null {
  if (!value || value.trim().toLowerCase() === "all") return null;
  return normalizeStatus(value);
}

function normalizeDate(value: string | null | undefined) {
  const date = value?.trim();
  if (!date) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new AppError("BAD_REQUEST", "due date must use YYYY-MM-DD format");
  }
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new AppError("BAD_REQUEST", "due date must be a valid calendar date");
  }
  return date;
}

function normalizeInput(input: TodoInput): TodoInput {
  const title = cleanName(input.title);
  if (!title) throw new AppError("BAD_REQUEST", "todo title must not be empty");
  if (title.length > 500) throw new AppError("BAD_REQUEST", "todo title is too long");
  if (
    input.assignee_member_id !== null &&
    (!Number.isInteger(input.assignee_member_id) || input.assignee_member_id <= 0)
  ) {
    throw new AppError("BAD_REQUEST", "assignee not found");
  }

  return {
    title,
    assignee_member_id: input.assignee_member_id,
    due_date: normalizeDate(input.due_date),
    status: normalizeStatus(input.status),
  };
}

async function validateAssignee(ctx: AppContext, memberID: number | null) {
  if (memberID === null) return;
  const rows = await ctx.db
    .select({ id: householdMembers.id })
    .from(householdMembers)
    .innerJoin(user, eq(user.id, householdMembers.userId))
    .where(
      and(
        eq(householdMembers.id, memberID),
        eq(householdMembers.householdId, ctx.identity.householdId),
        isNull(user.disabledAt),
      ),
    )
    .limit(1);
  if (!rows[0]) throw new AppError("BAD_REQUEST", "assignee not found");
}

function todoSelect() {
  return {
    id: todos.id,
    householdId: todos.householdId,
    recurrenceId: todos.recurrenceId,
    occurrenceDate: todos.occurrenceDate,
    title: todos.title,
    assigneeMemberId: todos.assigneeMemberId,
    assigneeName: user.name,
    dueDate: todos.dueDate,
    status: todos.status,
    completedAt: todos.completedAt,
    completedByMemberId: todos.completedByMemberId,
    createdAt: todos.createdAt,
    updatedAt: todos.updatedAt,
  };
}

type TodoRow = {
  id: number;
  householdId: number;
  recurrenceId: number | null;
  occurrenceDate: string | null;
  title: string;
  assigneeMemberId: number | null;
  assigneeName: string | null;
  dueDate: string | null;
  status: string;
  completedAt: Date | number | string | null;
  completedByMemberId: number | null;
  createdAt: Date | number | string;
  updatedAt: Date | number | string;
};

function toPublicTodo(row: TodoRow): Todo {
  return {
    id: row.id,
    household_id: row.householdId,
    recurrence_id: row.recurrenceId,
    occurrence_date: row.occurrenceDate,
    title: row.title,
    assignee_member_id: row.assigneeMemberId,
    assignee_name: row.assigneeName,
    due_date: row.dueDate,
    status: row.status as TodoStatus,
    completed_at: iso(row.completedAt),
    completed_by_member_id: row.completedByMemberId,
    created_at: iso(row.createdAt)!,
    updated_at: iso(row.updatedAt)!,
  };
}

async function loadTodoRow(ctx: AppContext, todoID: number) {
  const rows = await ctx.db
    .select(todoSelect())
    .from(todos)
    .leftJoin(householdMembers, eq(householdMembers.id, todos.assigneeMemberId))
    .leftJoin(user, eq(user.id, householdMembers.userId))
    .where(and(eq(todos.id, todoID), eq(todos.householdId, ctx.identity.householdId)))
    .limit(1);
  const row = rows[0] as TodoRow | undefined;
  if (!row) throw new AppError("NOT_FOUND", "todo not found");
  return row;
}

function completionAudit(
  ctx: AppContext,
  status: TodoStatus,
  existing: TodoRow | null,
): { completedAt: Date | null; completedByMemberId: number | null } {
  if (status !== "completed") {
    return { completedAt: null, completedByMemberId: null };
  }
  if (existing?.status === "completed" && existing.completedAt) {
    return {
      completedAt:
        existing.completedAt instanceof Date
          ? existing.completedAt
          : new Date(existing.completedAt),
      completedByMemberId: existing.completedByMemberId,
    };
  }
  return { completedAt: new Date(), completedByMemberId: ctx.identity.memberId };
}

export async function listTodoAssignees(ctx: AppContext) {
  const rows = await ctx.db
    .select({
      id: householdMembers.id,
      householdId: householdMembers.householdId,
      userId: user.id,
      username: user.username,
      displayName: user.name,
      role: householdMembers.role,
    })
    .from(householdMembers)
    .innerJoin(user, eq(user.id, householdMembers.userId))
    .where(and(eq(householdMembers.householdId, ctx.identity.householdId), isNull(user.disabledAt)))
    .orderBy(asc(householdMembers.id));

  return {
    members: rows.map((row): TodoAssignee => ({
      id: row.id,
      household_id: row.householdId,
      user_id: row.userId,
      username: row.username,
      display_name: row.displayName,
      role: row.role,
    })),
  };
}

export async function listTodos(ctx: AppContext, input: TodoListInput = {}) {
  const assigneeFilter = normalizeAssigneeFilter(input.assignee_filter);
  const statusFilter = normalizeStatusFilter(input.status_filter);
  const filters = [eq(todos.householdId, ctx.identity.householdId)];

  if (assigneeFilter === "assigned") {
    filters.push(eq(todos.assigneeMemberId, ctx.identity.memberId));
  } else if (assigneeFilter === "unassigned") {
    filters.push(isNull(todos.assigneeMemberId));
  }
  if (statusFilter) filters.push(eq(todos.status, statusFilter));

  const rows = await ctx.db
    .select(todoSelect())
    .from(todos)
    .leftJoin(householdMembers, eq(householdMembers.id, todos.assigneeMemberId))
    .leftJoin(user, eq(user.id, householdMembers.userId))
    .where(and(...filters))
    .orderBy(sql`${todos.dueDate} IS NOT NULL`, asc(todos.dueDate), asc(todos.id));

  return { todos: rows.map((row) => toPublicTodo(row as TodoRow)) };
}

export async function getTodo(ctx: AppContext, todoID: number) {
  return toPublicTodo(await loadTodoRow(ctx, todoID));
}

export async function createTodo(ctx: AppContext, input: TodoInput) {
  const normalized = normalizeInput(input);
  await validateAssignee(ctx, normalized.assignee_member_id);
  const now = new Date();
  const audit = completionAudit(ctx, normalized.status, null);
  const rows = await ctx.db
    .insert(todos)
    .values({
      householdId: ctx.identity.householdId,
      title: normalized.title,
      assigneeMemberId: normalized.assignee_member_id,
      dueDate: normalized.due_date,
      status: normalized.status,
      completedAt: audit.completedAt,
      completedByMemberId: audit.completedByMemberId,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: todos.id });
  const todoID = rows[0]?.id;
  if (!todoID) throw new Error("todo insert returned no row");
  return getTodo(ctx, todoID);
}

export async function updateTodo(ctx: AppContext, todoID: number, input: TodoInput) {
  const existing = await loadTodoRow(ctx, todoID);
  const normalized = normalizeInput(input);
  await validateAssignee(ctx, normalized.assignee_member_id);
  const audit = completionAudit(ctx, normalized.status, existing);
  const rows = await ctx.db
    .update(todos)
    .set({
      title: normalized.title,
      assigneeMemberId: normalized.assignee_member_id,
      dueDate: normalized.due_date,
      status: normalized.status,
      completedAt: audit.completedAt,
      completedByMemberId: audit.completedByMemberId,
      updatedAt: new Date(),
    })
    .where(and(eq(todos.id, todoID), eq(todos.householdId, ctx.identity.householdId)))
    .returning({ id: todos.id });
  if (!rows[0]) throw new AppError("NOT_FOUND", "todo not found");
  return getTodo(ctx, todoID);
}

export async function updateTodoStatus(ctx: AppContext, todoID: number, status: TodoStatus) {
  const existing = await loadTodoRow(ctx, todoID);
  const audit = completionAudit(ctx, status, existing);
  const rows = await ctx.db
    .update(todos)
    .set({
      status,
      completedAt: audit.completedAt,
      completedByMemberId: audit.completedByMemberId,
      updatedAt: new Date(),
    })
    .where(and(eq(todos.id, todoID), eq(todos.householdId, ctx.identity.householdId)))
    .returning({ id: todos.id });
  if (!rows[0]) throw new AppError("NOT_FOUND", "todo not found");
  return getTodo(ctx, todoID);
}

export async function deleteTodo(ctx: AppContext, todoID: number) {
  const rows = await ctx.db
    .delete(todos)
    .where(and(eq(todos.id, todoID), eq(todos.householdId, ctx.identity.householdId)))
    .returning({ id: todos.id });
  if (!rows[0]) throw new AppError("NOT_FOUND", "todo not found");
}
