import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { AppContext } from "../../server/context";
import { AppError } from "../../server/context";
import { cleanName, iso } from "../../server/format";
import { householdMembers, todoRecurrences, todos, user } from "../../server/db/schema";
import {
  formatRecurrenceRule,
  householdDate,
  nextOccurrenceAfter,
  nextOccurrenceOnOrAfter,
  normalizePattern,
  parseRecurrenceRule,
  systemHouseholdClock,
  type HouseholdClock,
  type RecurrenceFrequency,
  type RecurrencePattern,
  type RecurrenceWeekday,
} from "./recurrence";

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

export type TodoServiceOptions = {
  clock?: HouseholdClock;
};

export type TodoRecurrenceInput = {
  title: string;
  default_assignee_member_id: number | null;
  start_date: string;
  frequency: RecurrenceFrequency;
  interval: number;
  weekdays: RecurrenceWeekday[];
  end_date: string | null;
  active?: boolean;
};

export type TodoRecurrence = {
  id: number;
  household_id: number;
  title: string;
  default_assignee_member_id: number | null;
  start_date: string;
  recurrence_rule: string;
  frequency: RecurrenceFrequency;
  interval: number;
  weekdays: RecurrenceWeekday[];
  end_date: string | null;
  active: boolean;
  next_todo_id: number | null;
  next_occurrence_date: string | null;
  created_at: string;
  updated_at: string;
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

function normalizeRecurrenceInput(input: TodoRecurrenceInput) {
  const title = cleanName(input.title);
  if (!title) throw new AppError("BAD_REQUEST", "recurring todo title must not be empty");
  if (title.length > 500) throw new AppError("BAD_REQUEST", "recurring todo title is too long");
  if (
    input.default_assignee_member_id !== null &&
    (!Number.isInteger(input.default_assignee_member_id) || input.default_assignee_member_id <= 0)
  ) {
    throw new AppError("BAD_REQUEST", "assignee not found");
  }

  const startDate = normalizeDate(input.start_date);
  if (!startDate) throw new AppError("BAD_REQUEST", "recurrence start date is required");
  const endDate = normalizeDate(input.end_date);
  if (endDate && endDate < startDate) {
    throw new AppError("BAD_REQUEST", "recurrence end date must not be before its start date");
  }

  let pattern: RecurrencePattern;
  try {
    pattern = normalizePattern({
      frequency: input.frequency,
      interval: input.interval,
      weekdays: input.weekdays,
      startDate,
    });
  } catch (error) {
    throw new AppError(
      "BAD_REQUEST",
      error instanceof Error ? error.message : "invalid recurrence",
    );
  }

  return {
    title,
    default_assignee_member_id: input.default_assignee_member_id,
    start_date: startDate,
    frequency: pattern.frequency,
    interval: pattern.interval,
    weekdays: pattern.weekdays,
    end_date: endDate,
    active: input.active ?? true,
    pattern,
  };
}

function serviceNow(options: TodoServiceOptions) {
  const now = (options.clock ?? systemHouseholdClock)();
  if (Number.isNaN(now.getTime())) throw new AppError("BAD_REQUEST", "invalid household clock");
  return now;
}

function recurrenceToday(ctx: AppContext, now: Date) {
  try {
    return householdDate(ctx.identity.householdTimezone, () => now);
  } catch (error) {
    throw new AppError("BAD_REQUEST", error instanceof Error ? error.message : "invalid timezone");
  }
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
  now: Date,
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
  return { completedAt: now, completedByMemberId: ctx.identity.memberId };
}

function recurrenceSelect() {
  return {
    id: todoRecurrences.id,
    householdId: todoRecurrences.householdId,
    title: todoRecurrences.title,
    defaultAssigneeMemberId: todoRecurrences.defaultAssigneeMemberId,
    startDate: todoRecurrences.startDate,
    recurrenceRule: todoRecurrences.recurrenceRule,
    endDate: todoRecurrences.endDate,
    active: todoRecurrences.active,
    nextTodoId: todos.id,
    nextOccurrenceDate: todos.occurrenceDate,
    createdAt: todoRecurrences.createdAt,
    updatedAt: todoRecurrences.updatedAt,
  };
}

type TodoRecurrenceRow = {
  id: number;
  householdId: number;
  title: string;
  defaultAssigneeMemberId: number | null;
  startDate: string;
  recurrenceRule: string;
  endDate: string | null;
  active: boolean;
  nextTodoId: number | null;
  nextOccurrenceDate: string | null;
  createdAt: Date | number | string;
  updatedAt: Date | number | string;
};

function toPublicRecurrence(row: TodoRecurrenceRow): TodoRecurrence {
  let pattern: RecurrencePattern;
  try {
    pattern = parseRecurrenceRule(row.recurrenceRule);
  } catch {
    throw new Error("stored recurrence rule is invalid");
  }
  return {
    id: row.id,
    household_id: row.householdId,
    title: row.title,
    default_assignee_member_id: row.defaultAssigneeMemberId,
    start_date: row.startDate,
    recurrence_rule: row.recurrenceRule,
    frequency: pattern.frequency,
    interval: pattern.interval,
    weekdays: pattern.weekdays,
    end_date: row.endDate,
    active: row.active,
    next_todo_id: row.nextTodoId,
    next_occurrence_date: row.nextOccurrenceDate,
    created_at: iso(row.createdAt)!,
    updated_at: iso(row.updatedAt)!,
  };
}

async function loadTodoRecurrenceRow(ctx: AppContext, recurrenceID: number) {
  const rows = await ctx.db
    .select(recurrenceSelect())
    .from(todoRecurrences)
    .leftJoin(todos, and(eq(todos.recurrenceId, todoRecurrences.id), eq(todos.status, "open")))
    .where(
      and(
        eq(todoRecurrences.id, recurrenceID),
        eq(todoRecurrences.householdId, ctx.identity.householdId),
      ),
    )
    .limit(1);
  const row = rows[0] as TodoRecurrenceRow | undefined;
  if (!row) throw new AppError("NOT_FOUND", "todo recurrence not found");
  return row;
}

async function loadOpenRecurrenceTodo(ctx: AppContext, recurrenceID: number) {
  const rows = await ctx.db
    .select({
      id: todos.id,
      occurrenceDate: todos.occurrenceDate,
    })
    .from(todos)
    .where(
      and(
        eq(todos.recurrenceId, recurrenceID),
        eq(todos.householdId, ctx.identity.householdId),
        eq(todos.status, "open"),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

async function loadLatestRecurrenceOccurrence(ctx: AppContext, recurrenceID: number) {
  const rows = await ctx.db
    .select({ occurrenceDate: todos.occurrenceDate })
    .from(todos)
    .where(
      and(
        eq(todos.recurrenceId, recurrenceID),
        eq(todos.householdId, ctx.identity.householdId),
        isNotNull(todos.occurrenceDate),
      ),
    )
    .orderBy(desc(todos.occurrenceDate), desc(todos.id))
    .limit(1);
  return rows[0] ?? null;
}

function recurrencePattern(row: { recurrenceRule: string; startDate: string }) {
  try {
    return parseRecurrenceRule(row.recurrenceRule);
  } catch {
    throw new Error(`stored recurrence ${row.startDate} rule is invalid`);
  }
}

function nextDateForRecurrence(
  row: {
    startDate: string;
    recurrenceRule: string;
    endDate: string | null;
  },
  targetDate: string,
  strict: boolean,
) {
  const pattern = recurrencePattern(row);
  return strict
    ? nextOccurrenceAfter(pattern, row.startDate, targetDate, row.endDate)
    : nextOccurrenceOnOrAfter(pattern, row.startDate, targetDate, row.endDate);
}

async function loadRecurrenceDefinition(ctx: AppContext, recurrenceID: number) {
  const rows = await ctx.db
    .select({
      id: todoRecurrences.id,
      householdId: todoRecurrences.householdId,
      title: todoRecurrences.title,
      defaultAssigneeMemberId: todoRecurrences.defaultAssigneeMemberId,
      startDate: todoRecurrences.startDate,
      recurrenceRule: todoRecurrences.recurrenceRule,
      endDate: todoRecurrences.endDate,
      active: todoRecurrences.active,
    })
    .from(todoRecurrences)
    .where(
      and(
        eq(todoRecurrences.id, recurrenceID),
        eq(todoRecurrences.householdId, ctx.identity.householdId),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) throw new AppError("NOT_FOUND", "todo recurrence not found");
  return row;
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

async function saveTodo(
  ctx: AppContext,
  todoID: number,
  existing: TodoRow,
  normalized: TodoInput,
  options: TodoServiceOptions,
) {
  const now = serviceNow(options);
  const audit = completionAudit(ctx, normalized.status, existing, now);
  const shouldAdvance =
    existing.recurrenceId !== null &&
    existing.status === "open" &&
    (normalized.status === "completed" || normalized.status === "cancelled");
  const shouldReopen =
    existing.recurrenceId !== null && existing.status !== "open" && normalized.status === "open";

  if (shouldReopen) {
    const statements: any[] = [
      ctx.db
        .delete(todos)
        .where(
          and(
            eq(todos.recurrenceId, existing.recurrenceId!),
            eq(todos.householdId, ctx.identity.householdId),
            eq(todos.status, "open"),
          ),
        ),
      ctx.db
        .update(todos)
        .set({
          title: normalized.title,
          assigneeMemberId: normalized.assignee_member_id,
          dueDate: normalized.due_date,
          status: normalized.status,
          completedAt: audit.completedAt,
          completedByMemberId: audit.completedByMemberId,
          updatedAt: now,
        })
        .where(and(eq(todos.id, todoID), eq(todos.householdId, ctx.identity.householdId)))
        .returning({ id: todos.id }),
    ];
    const results = (await ctx.db.batch(statements as any)) as Array<Array<{ id: number }>>;
    if (!results[1]?.[0]) throw new AppError("NOT_FOUND", "todo not found");
    return getTodo(ctx, todoID);
  }

  if (!shouldAdvance) {
    const rows = await ctx.db
      .update(todos)
      .set({
        title: normalized.title,
        assigneeMemberId: normalized.assignee_member_id,
        dueDate: normalized.due_date,
        status: normalized.status,
        completedAt: audit.completedAt,
        completedByMemberId: audit.completedByMemberId,
        updatedAt: now,
      })
      .where(and(eq(todos.id, todoID), eq(todos.householdId, ctx.identity.householdId)))
      .returning({ id: todos.id });
    if (!rows[0]) throw new AppError("NOT_FOUND", "todo not found");
    return getTodo(ctx, todoID);
  }

  const recurrenceID = existing.recurrenceId;
  if (recurrenceID === null) throw new Error("recurring todo has no recurrence definition");
  const recurrence = await loadRecurrenceDefinition(ctx, recurrenceID);
  const today = recurrenceToday(ctx, now);
  const afterDate =
    existing.occurrenceDate && existing.occurrenceDate > today ? existing.occurrenceDate : today;
  const nextDate = recurrence.active ? nextDateForRecurrence(recurrence, afterDate, true) : null;
  const statements: any[] = [
    ctx.db
      .update(todos)
      .set({
        title: normalized.title,
        assigneeMemberId: normalized.assignee_member_id,
        dueDate: normalized.due_date,
        status: normalized.status,
        completedAt: audit.completedAt,
        completedByMemberId: audit.completedByMemberId,
        updatedAt: now,
      })
      .where(
        and(
          eq(todos.id, todoID),
          eq(todos.householdId, ctx.identity.householdId),
          eq(todos.status, "open"),
        ),
      )
      .returning({ id: todos.id }),
  ];

  if (nextDate) {
    statements.push(
      ctx.db
        .insert(todos)
        .values({
          householdId: ctx.identity.householdId,
          recurrenceId: recurrence.id,
          occurrenceDate: nextDate,
          title: recurrence.title,
          assigneeMemberId: recurrence.defaultAssigneeMemberId,
          dueDate: nextDate,
          status: "open",
          completedAt: null,
          completedByMemberId: null,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: [todos.recurrenceId, todos.occurrenceDate] })
        .returning({ id: todos.id }),
    );
  } else if (recurrence.active) {
    statements.push(
      ctx.db
        .update(todoRecurrences)
        .set({ active: false, updatedAt: now })
        .where(
          and(
            eq(todoRecurrences.id, recurrence.id),
            eq(todoRecurrences.householdId, ctx.identity.householdId),
          ),
        )
        .returning({ id: todoRecurrences.id }),
    );
  }

  const results = (await ctx.db.batch(statements as any)) as Array<Array<{ id: number }>>;
  if (!results[0]?.[0]) throw new AppError("NOT_FOUND", "todo not found");
  return getTodo(ctx, todoID);
}

export async function createTodo(
  ctx: AppContext,
  input: TodoInput,
  options: TodoServiceOptions = {},
) {
  const normalized = normalizeInput(input);
  await validateAssignee(ctx, normalized.assignee_member_id);
  const now = serviceNow(options);
  const audit = completionAudit(ctx, normalized.status, null, now);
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

export async function updateTodo(
  ctx: AppContext,
  todoID: number,
  input: TodoInput,
  options: TodoServiceOptions = {},
) {
  const existing = await loadTodoRow(ctx, todoID);
  const normalized = normalizeInput(input);
  await validateAssignee(ctx, normalized.assignee_member_id);
  return saveTodo(ctx, todoID, existing, normalized, options);
}

export async function updateTodoStatus(
  ctx: AppContext,
  todoID: number,
  status: TodoStatus,
  options: TodoServiceOptions = {},
) {
  const existing = await loadTodoRow(ctx, todoID);
  const normalizedStatus = normalizeStatus(status);
  return saveTodo(
    ctx,
    todoID,
    existing,
    {
      title: existing.title,
      assignee_member_id: existing.assigneeMemberId,
      due_date: existing.dueDate,
      status: normalizedStatus,
    },
    options,
  );
}

export async function deleteTodo(
  ctx: AppContext,
  todoID: number,
  options: TodoServiceOptions = {},
) {
  const existing = await loadTodoRow(ctx, todoID);
  if (existing.recurrenceId === null || existing.status !== "open") {
    const rows = await ctx.db
      .delete(todos)
      .where(and(eq(todos.id, todoID), eq(todos.householdId, ctx.identity.householdId)))
      .returning({ id: todos.id });
    if (!rows[0]) throw new AppError("NOT_FOUND", "todo not found");
    return;
  }

  const recurrence = await loadRecurrenceDefinition(ctx, existing.recurrenceId);
  const now = serviceNow(options);
  const today = recurrenceToday(ctx, now);
  const afterDate =
    existing.occurrenceDate && existing.occurrenceDate > today ? existing.occurrenceDate : today;
  const nextDate = recurrence.active ? nextDateForRecurrence(recurrence, afterDate, true) : null;
  const statements: any[] = [
    ctx.db
      .delete(todos)
      .where(
        and(
          eq(todos.id, todoID),
          eq(todos.householdId, ctx.identity.householdId),
          eq(todos.status, "open"),
        ),
      )
      .returning({ id: todos.id }),
  ];

  if (nextDate) {
    statements.push(
      ctx.db
        .insert(todos)
        .values({
          householdId: ctx.identity.householdId,
          recurrenceId: recurrence.id,
          occurrenceDate: nextDate,
          title: recurrence.title,
          assigneeMemberId: recurrence.defaultAssigneeMemberId,
          dueDate: nextDate,
          status: "open",
          completedAt: null,
          completedByMemberId: null,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: [todos.recurrenceId, todos.occurrenceDate] }),
    );
  } else if (recurrence.active) {
    statements.push(
      ctx.db
        .update(todoRecurrences)
        .set({ active: false, updatedAt: now })
        .where(
          and(
            eq(todoRecurrences.id, recurrence.id),
            eq(todoRecurrences.householdId, ctx.identity.householdId),
          ),
        ),
    );
  }

  const results = (await ctx.db.batch(statements as any)) as Array<Array<{ id: number }>>;
  if (!results[0]?.[0]) throw new AppError("NOT_FOUND", "todo not found");
}

export async function listTodoRecurrences(ctx: AppContext) {
  const rows = await ctx.db
    .select(recurrenceSelect())
    .from(todoRecurrences)
    .leftJoin(todos, and(eq(todos.recurrenceId, todoRecurrences.id), eq(todos.status, "open")))
    .where(eq(todoRecurrences.householdId, ctx.identity.householdId))
    .orderBy(asc(todoRecurrences.startDate), asc(todoRecurrences.id));
  return { recurrences: rows.map((row) => toPublicRecurrence(row as TodoRecurrenceRow)) };
}

export async function getTodoRecurrence(ctx: AppContext, recurrenceID: number) {
  return toPublicRecurrence(await loadTodoRecurrenceRow(ctx, recurrenceID));
}

export async function createTodoRecurrence(
  ctx: AppContext,
  input: TodoRecurrenceInput,
  options: TodoServiceOptions = {},
) {
  const normalized = normalizeRecurrenceInput(input);
  await validateAssignee(ctx, normalized.default_assignee_member_id);
  const now = serviceNow(options);
  const today = recurrenceToday(ctx, now);
  const nextDate = normalized.active
    ? nextOccurrenceOnOrAfter(normalized.pattern, normalized.start_date, today, normalized.end_date)
    : null;
  const recurrenceRows = await ctx.db
    .insert(todoRecurrences)
    .values({
      householdId: ctx.identity.householdId,
      title: normalized.title,
      defaultAssigneeMemberId: normalized.default_assignee_member_id,
      startDate: normalized.start_date,
      recurrenceRule: formatRecurrenceRule(normalized.pattern),
      endDate: normalized.end_date,
      active: normalized.active && nextDate !== null,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: todoRecurrences.id });
  const recurrenceID = recurrenceRows[0]?.id;
  if (!recurrenceID) throw new Error("todo recurrence insert returned no row");

  try {
    if (nextDate) {
      await ctx.db.insert(todos).values({
        householdId: ctx.identity.householdId,
        recurrenceId: recurrenceID,
        occurrenceDate: nextDate,
        title: normalized.title,
        assigneeMemberId: normalized.default_assignee_member_id,
        dueDate: nextDate,
        status: "open",
        completedAt: null,
        completedByMemberId: null,
        createdAt: now,
        updatedAt: now,
      });
    }
  } catch (error) {
    await ctx.db.delete(todoRecurrences).where(eq(todoRecurrences.id, recurrenceID));
    throw error;
  }
  return getTodoRecurrence(ctx, recurrenceID);
}

export async function updateTodoRecurrence(
  ctx: AppContext,
  recurrenceID: number,
  input: TodoRecurrenceInput,
  options: TodoServiceOptions = {},
) {
  await loadTodoRecurrenceRow(ctx, recurrenceID);
  const normalized = normalizeRecurrenceInput(input);
  await validateAssignee(ctx, normalized.default_assignee_member_id);
  const now = serviceNow(options);
  const today = recurrenceToday(ctx, now);
  const openTodo = await loadOpenRecurrenceTodo(ctx, recurrenceID);
  const latestOccurrence = await loadLatestRecurrenceOccurrence(ctx, recurrenceID);
  const nextDate = normalized.active
    ? openTodo?.occurrenceDate
      ? nextOccurrenceOnOrAfter(
          normalized.pattern,
          normalized.start_date,
          openTodo.occurrenceDate > today ? openTodo.occurrenceDate : today,
          normalized.end_date,
        )
      : latestOccurrence?.occurrenceDate
        ? nextOccurrenceAfter(
            normalized.pattern,
            normalized.start_date,
            latestOccurrence.occurrenceDate > today ? latestOccurrence.occurrenceDate : today,
            normalized.end_date,
          )
        : nextOccurrenceOnOrAfter(
            normalized.pattern,
            normalized.start_date,
            today,
            normalized.end_date,
          )
    : null;
  const statements: any[] = [
    ctx.db
      .update(todoRecurrences)
      .set({
        title: normalized.title,
        defaultAssigneeMemberId: normalized.default_assignee_member_id,
        startDate: normalized.start_date,
        recurrenceRule: formatRecurrenceRule(normalized.pattern),
        endDate: normalized.end_date,
        active: normalized.active && nextDate !== null,
        updatedAt: now,
      })
      .where(
        and(
          eq(todoRecurrences.id, recurrenceID),
          eq(todoRecurrences.householdId, ctx.identity.householdId),
        ),
      ),
  ];

  if (openTodo && nextDate) {
    statements.push(
      ctx.db
        .update(todos)
        .set({
          occurrenceDate: nextDate,
          title: normalized.title,
          assigneeMemberId: normalized.default_assignee_member_id,
          dueDate: nextDate,
          updatedAt: now,
        })
        .where(
          and(
            eq(todos.id, openTodo.id),
            eq(todos.householdId, ctx.identity.householdId),
            eq(todos.status, "open"),
          ),
        ),
    );
  } else if (openTodo && !nextDate) {
    statements.push(
      ctx.db
        .delete(todos)
        .where(and(eq(todos.id, openTodo.id), eq(todos.householdId, ctx.identity.householdId))),
    );
  } else if (!openTodo && nextDate) {
    statements.push(
      ctx.db
        .insert(todos)
        .values({
          householdId: ctx.identity.householdId,
          recurrenceId: recurrenceID,
          occurrenceDate: nextDate,
          title: normalized.title,
          assigneeMemberId: normalized.default_assignee_member_id,
          dueDate: nextDate,
          status: "open",
          completedAt: null,
          completedByMemberId: null,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: [todos.recurrenceId, todos.occurrenceDate] }),
    );
  }
  await ctx.db.batch(statements as any);
  return getTodoRecurrence(ctx, recurrenceID);
}

export async function deleteTodoRecurrence(ctx: AppContext, recurrenceID: number) {
  const rows = await ctx.db
    .delete(todoRecurrences)
    .where(
      and(
        eq(todoRecurrences.id, recurrenceID),
        eq(todoRecurrences.householdId, ctx.identity.householdId),
      ),
    )
    .returning({ id: todoRecurrences.id });
  if (!rows[0]) throw new AppError("NOT_FOUND", "todo recurrence not found");
}
