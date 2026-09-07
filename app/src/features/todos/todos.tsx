import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Form } from "../../components/ui/form";
import { OptionField } from "../../components/ui/option-field";
import { Panel } from "../../components/ui/panel";
import { SectionHeading } from "../../components/ui/section-heading";
import { FormError } from "../../components/ui/text";
import { useSession } from "../auth/use-session";
import {
  todoAssigneesQueryOptions,
  todoRecurrencesQueryOptions,
  todosQueryOptions,
} from "./queries";
import {
  addTodo,
  addTodoRecurrence,
  editTodo,
  editTodoRecurrence,
  removeTodo,
  removeTodoRecurrence,
  setTodoStatus,
} from "./server";
import type { Todo, TodoRecurrence, TodoStatus } from "./service";
import {
  RECURRENCE_FREQUENCIES,
  RECURRENCE_WEEKDAYS,
  type RecurrenceFrequency,
  type RecurrenceWeekday,
} from "./recurrence";
import styles from "./todos.module.css";

type EditorMode = "once" | "recurring";

type TodoEditorValues = {
  title: string;
  assigneeMemberID: string;
  mode: EditorMode;
  dueDate: string;
  status: TodoStatus;
  startDate: string;
  frequency: RecurrenceFrequency;
  interval: string;
  weekdays: RecurrenceWeekday[];
  endDate: string;
  active: boolean;
};

type AssigneeFilter = "all" | "assigned" | "unassigned";
type StatusFilter = "all" | TodoStatus;

function emptyEditor(): TodoEditorValues {
  return {
    title: "",
    assigneeMemberID: "unassigned",
    mode: "once",
    dueDate: "",
    status: "open",
    startDate: "",
    frequency: "WEEKLY",
    interval: "1",
    weekdays: ["MO"],
    endDate: "",
    active: true,
  };
}

function recurrenceEditorValues(recurrence: TodoRecurrence): TodoEditorValues {
  return {
    ...emptyEditor(),
    title: recurrence.title,
    assigneeMemberID:
      recurrence.default_assignee_member_id === null
        ? "unassigned"
        : String(recurrence.default_assignee_member_id),
    mode: "recurring",
    startDate: recurrence.start_date,
    frequency: recurrence.frequency,
    interval: String(recurrence.interval),
    weekdays: recurrence.weekdays,
    endDate: recurrence.end_date ?? "",
    active: recurrence.active,
  };
}

function recurrenceServerInput(values: TodoEditorValues) {
  return {
    title: values.title,
    defaultAssigneeMemberID:
      values.assigneeMemberID === "unassigned" ? null : Number(values.assigneeMemberID),
    startDate: values.startDate,
    frequency: values.frequency,
    interval: Number(values.interval),
    weekdays: values.weekdays,
    endDate: values.endDate || null,
    active: values.active,
  };
}

function todoEditorValues(todo: Todo): TodoEditorValues {
  return {
    ...emptyEditor(),
    title: todo.title,
    assigneeMemberID:
      todo.assignee_member_id === null ? "unassigned" : String(todo.assignee_member_id),
    dueDate: todo.due_date ?? "",
    status: todo.status,
  };
}

function todoServerInput(values: TodoEditorValues) {
  return {
    title: values.title,
    assigneeMemberID:
      values.assigneeMemberID === "unassigned" ? null : Number(values.assigneeMemberID),
    dueDate: values.dueDate || null,
    status: values.status,
  };
}

function formatDueDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function statusLabel(status: TodoStatus) {
  return status === "cancelled" ? "Cancelled" : status.slice(0, 1).toUpperCase() + status.slice(1);
}

const weekdayLabels: Record<RecurrenceWeekday, string> = {
  MO: "Mon",
  TU: "Tue",
  WE: "Wed",
  TH: "Thu",
  FR: "Fri",
  SA: "Sat",
  SU: "Sun",
};

function recurrenceDescription(recurrence: TodoRecurrence) {
  const frequency = recurrence.frequency === "DAILY" ? "day" : "week";
  const interval =
    recurrence.interval === 1 ? `Every ${frequency}` : `Every ${recurrence.interval} ${frequency}s`;
  if (recurrence.frequency === "WEEKLY" && recurrence.weekdays.length > 0) {
    return `${interval} · ${recurrence.weekdays.map((day) => weekdayLabels[day]).join(", ")}`;
  }
  return interval;
}

export function TodosPanel() {
  const queryClient = useQueryClient();
  const session = useSession();
  const householdID = session.household?.id;
  const [assigneeFilter, setAssigneeFilter] = useState<AssigneeFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [editingTodoID, setEditingTodoID] = useState<number | null>(null);
  const [editingRecurrenceID, setEditingRecurrenceID] = useState<number | null>(null);
  const todosQuery = useQuery(todosQueryOptions(householdID, assigneeFilter, statusFilter));
  const assigneesQuery = useQuery(todoAssigneesQueryOptions(householdID));
  const recurrencesQuery = useQuery(todoRecurrencesQueryOptions(householdID));
  const editorSaveMutation = useMutation({
    mutationFn: (values: TodoEditorValues) => {
      if (values.mode === "recurring") {
        return editingRecurrenceID === null
          ? addTodoRecurrence({ data: recurrenceServerInput(values) })
          : editTodoRecurrence({
              data: { todoID: editingRecurrenceID, ...recurrenceServerInput(values) },
            });
      }

      return editingTodoID === null
        ? addTodo({ data: todoServerInput(values) })
        : editTodo({ data: { todoID: editingTodoID, ...todoServerInput(values) } });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["todos"] });
      void queryClient.invalidateQueries({ queryKey: ["todo-recurrences"] });
      resetEditor();
    },
  });
  const statusMutation = useMutation({
    mutationFn: ({ todoID, status }: { todoID: number; status: TodoStatus }) =>
      setTodoStatus({ data: { todoID, status } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["todos"] });
      void queryClient.invalidateQueries({ queryKey: ["todo-recurrences"] });
    },
  });
  const recurrenceDeleteMutation = useMutation({
    mutationFn: (recurrenceID: number) => removeTodoRecurrence({ data: { todoID: recurrenceID } }),
    onSuccess: (_data, recurrenceID) => {
      void queryClient.invalidateQueries({ queryKey: ["todo-recurrences"] });
      void queryClient.invalidateQueries({ queryKey: ["todos"] });
      if (editingRecurrenceID === recurrenceID) resetEditor();
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (todoID: number) => removeTodo({ data: { todoID } }),
    onSuccess: (_data, todoID) => {
      void queryClient.invalidateQueries({ queryKey: ["todos"] });
      void queryClient.invalidateQueries({ queryKey: ["todo-recurrences"] });
      if (editingTodoID === todoID) resetEditor();
    },
  });
  const form = useForm({
    defaultValues: emptyEditor(),
    onSubmit: ({ value }) => editorSaveMutation.mutateAsync(value),
  });

  function resetEditor() {
    setEditingTodoID(null);
    setEditingRecurrenceID(null);
    form.reset(emptyEditor());
  }

  function editItem(todo: Todo) {
    setEditingRecurrenceID(null);
    setEditingTodoID(todo.id);
    form.reset(todoEditorValues(todo));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function editRecurrence(recurrence: TodoRecurrence) {
    setEditingTodoID(null);
    setEditingRecurrenceID(recurrence.id);
    form.reset(recurrenceEditorValues(recurrence));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const todos = todosQuery.data?.todos ?? [];
  const assignees = assigneesQuery.data?.members ?? [];
  const recurrences = recurrencesQuery.data?.recurrences ?? [];
  const error =
    recurrenceDeleteMutation.error ??
    editorSaveMutation.error ??
    statusMutation.error ??
    deleteMutation.error;
  const isEditing = editingTodoID !== null || editingRecurrenceID !== null;
  const canEdit = assignees.length > 0;
  const emptyMessage =
    assigneeFilter === "assigned"
      ? "No todos are assigned to you."
      : assigneeFilter === "unassigned"
        ? "No unassigned todos."
        : statusFilter === "all"
          ? "No todos yet. Add the first one above."
          : `No ${statusLabel(statusFilter)} todos.`;

  return (
    <div className={styles.workspace}>
      <Panel variant="solid" aria-labelledby="todo-editor-heading">
        <SectionHeading
          eyebrow="Keep life moving"
          title={
            editingRecurrenceID !== null
              ? "Edit recurring todo"
              : editingTodoID !== null
                ? "Edit todo"
                : "New todo"
          }
          titleId="todo-editor-heading"
          aside="One place for one-time jobs and household routines."
        />

        <Form formApi={form} className={styles.editorForm}>
          <form.Field name="title">
            {(field) => (
              <Field.Root className={styles.titleField}>
                <Field.Label>Todo</Field.Label>
                <Field.Control
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  placeholder="e.g. Book the dentist or put out the bins"
                  required
                />
              </Field.Root>
            )}
          </form.Field>
          <form.Field name="assigneeMemberID">
            {(field) => (
              <Field.Root>
                <Field.Label>Assignee</Field.Label>
                <OptionField
                  options={assignees
                    .map((member) => ({
                      value: String(member.id),
                      label:
                        member.id === session.household?.member_id
                          ? `${member.display_name} (you)`
                          : member.display_name,
                    }))
                    .concat([{ value: "unassigned", label: "Unassigned" }])}
                  value={field.state.value}
                  onValueChange={(value) => field.handleChange(value ?? "")}
                  onBlur={field.handleBlur}
                  aria-label="Assignee"
                  placeholder={canEdit ? "Anyone" : "No household members"}
                  disabled={!canEdit}
                />
              </Field.Root>
            )}
          </form.Field>
          <form.Field name="mode">
            {(field) => (
              <Field.Root className={styles.modeField}>
                <Field.Label>Schedule</Field.Label>
                <OptionField
                  options={[
                    { value: "once", label: "One time" },
                    { value: "recurring", label: "Repeats" },
                  ]}
                  value={field.state.value}
                  onValueChange={(value) => {
                    const mode = (value ?? "once") as EditorMode;
                    field.handleChange(mode);
                    if (mode === "recurring" && !form.getFieldValue("startDate")) {
                      form.setFieldValue("startDate", form.getFieldValue("dueDate"));
                    }
                    if (mode === "once" && !form.getFieldValue("dueDate")) {
                      form.setFieldValue("dueDate", form.getFieldValue("startDate"));
                    }
                  }}
                  onBlur={field.handleBlur}
                  aria-label="Schedule"
                  disabled={isEditing}
                />
              </Field.Root>
            )}
          </form.Field>

          <form.Subscribe selector={(state) => state.values.mode}>
            {(mode) =>
              mode === "once" ? (
                <>
                  <form.Field name="dueDate">
                    {(field) => (
                      <Field.Root>
                        <Field.Label>Due date</Field.Label>
                        <Field.Control
                          type="date"
                          value={field.state.value}
                          onValueChange={field.handleChange}
                          onBlur={field.handleBlur}
                        />
                      </Field.Root>
                    )}
                  </form.Field>
                  <form.Field name="status">
                    {(field) => (
                      <Field.Root>
                        <Field.Label>Status</Field.Label>
                        <OptionField
                          options={[
                            { value: "open", label: "Open" },
                            { value: "completed", label: "Completed" },
                            { value: "cancelled", label: "Cancelled" },
                          ]}
                          value={field.state.value}
                          onValueChange={(value) =>
                            field.handleChange((value ?? "open") as TodoStatus)
                          }
                          onBlur={field.handleBlur}
                          aria-label="Status"
                        />
                      </Field.Root>
                    )}
                  </form.Field>
                </>
              ) : (
                <div className={styles.recurrenceFields}>
                  <form.Field name="startDate">
                    {(field) => (
                      <Field.Root>
                        <Field.Label>Starts</Field.Label>
                        <Field.Control
                          type="date"
                          value={field.state.value}
                          onValueChange={field.handleChange}
                          onBlur={field.handleBlur}
                          required
                        />
                      </Field.Root>
                    )}
                  </form.Field>
                  <form.Field name="frequency">
                    {(field) => (
                      <Field.Root>
                        <Field.Label>Repeats</Field.Label>
                        <OptionField
                          options={RECURRENCE_FREQUENCIES.map((frequency) => ({
                            value: frequency,
                            label: frequency === "DAILY" ? "Daily" : "Weekly",
                          }))}
                          value={field.state.value}
                          onValueChange={(value) => {
                            const frequency = (value ?? "WEEKLY") as RecurrenceFrequency;
                            field.handleChange(frequency);
                            if (frequency === "DAILY") form.setFieldValue("weekdays", []);
                          }}
                          onBlur={field.handleBlur}
                          aria-label="Frequency"
                        />
                      </Field.Root>
                    )}
                  </form.Field>
                  <form.Field name="interval">
                    {(field) => (
                      <Field.Root>
                        <Field.Label>Every</Field.Label>
                        <Field.Control
                          type="number"
                          min="1"
                          max="365"
                          step="1"
                          value={field.state.value}
                          onValueChange={field.handleChange}
                          onBlur={field.handleBlur}
                          required
                        />
                      </Field.Root>
                    )}
                  </form.Field>
                  <form.Field name="endDate">
                    {(field) => (
                      <Field.Root>
                        <Field.Label>Ends</Field.Label>
                        <Field.Control
                          type="date"
                          value={field.state.value}
                          onValueChange={field.handleChange}
                          onBlur={field.handleBlur}
                        />
                      </Field.Root>
                    )}
                  </form.Field>
                  <form.Field name="weekdays">
                    {(field) => (
                      <fieldset className={styles.weekdayField}>
                        <legend>Weekdays</legend>
                        <div className={styles.weekdays}>
                          {RECURRENCE_WEEKDAYS.map((weekday) => (
                            <label className={styles.weekday} key={weekday}>
                              <input
                                type="checkbox"
                                aria-label={weekdayLabels[weekday]}
                                checked={field.state.value.includes(weekday)}
                                disabled={form.getFieldValue("frequency") === "DAILY"}
                                onChange={(event) => {
                                  const next = event.target.checked
                                    ? [...field.state.value, weekday]
                                    : field.state.value.filter((value) => value !== weekday);
                                  field.handleChange(next);
                                }}
                              />
                              {weekdayLabels[weekday]}
                            </label>
                          ))}
                        </div>
                      </fieldset>
                    )}
                  </form.Field>
                  <form.Field name="active">
                    {(field) => (
                      <label className={styles.activeField}>
                        <input
                          type="checkbox"
                          checked={field.state.value}
                          onChange={(event) => field.handleChange(event.target.checked)}
                        />
                        Keep generating future occurrences
                      </label>
                    )}
                  </form.Field>
                  <p className={styles.recurrenceHint}>Only the next occurrence is added.</p>
                </div>
              )
            }
          </form.Subscribe>
          {error instanceof Error && (
            <FormError className={styles.error}>{error.message}</FormError>
          )}
          <div className={styles.formActions}>
            <form.Subscribe selector={(state) => state.values.mode}>
              {(mode) => (
                <Button type="submit" disabled={editorSaveMutation.isPending}>
                  {editorSaveMutation.isPending
                    ? "Saving…"
                    : isEditing
                      ? "Save changes"
                      : mode === "recurring"
                        ? "Add recurring todo"
                        : "Add todo"}
                </Button>
              )}
            </form.Subscribe>
            {isEditing && (
              <Button type="button" variant="secondary" onClick={resetEditor}>
                Cancel
              </Button>
            )}
          </div>
        </Form>
      </Panel>

      <Panel variant="solid" aria-labelledby="todo-recurrence-heading">
        <SectionHeading
          eyebrow="On repeat"
          title="Recurring schedules"
          titleId="todo-recurrence-heading"
          aside={`${recurrences.length} ${recurrences.length === 1 ? "schedule" : "schedules"}`}
        />
        {recurrencesQuery.isError ? (
          <p className={styles.empty} role="alert">
            Could not load recurring todos. Please try again.
          </p>
        ) : recurrencesQuery.isLoading ? (
          <p className={styles.empty}>Loading recurring todos…</p>
        ) : recurrences.length === 0 ? (
          <p className={styles.empty}>No recurring todos yet.</p>
        ) : (
          <ul className={styles.list}>
            {recurrences.map((recurrence) => (
              <li className={styles.row} key={recurrence.id}>
                <div className={styles.rowCopy}>
                  <div className={styles.rowTitle}>
                    <strong>{recurrence.title}</strong>
                    <span className={`${styles.status} ${recurrence.active ? styles.active : ""}`}>
                      {recurrence.active ? "Active" : "Ended"}
                    </span>
                  </div>
                  <span className={styles.rowMeta}>
                    {recurrenceDescription(recurrence)}
                    <span aria-hidden="true">·</span>
                    {recurrence.next_occurrence_date
                      ? `Next ${formatDueDate(recurrence.next_occurrence_date)}`
                      : "No future occurrence"}
                  </span>
                </div>
                <div className={styles.rowActions}>
                  <Button
                    variant="secondary"
                    type="button"
                    aria-label={`Edit recurring ${recurrence.title}`}
                    onClick={() => editRecurrence(recurrence)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    type="button"
                    aria-label={`Remove recurring ${recurrence.title}`}
                    disabled={recurrenceDeleteMutation.isPending}
                    onClick={() => recurrenceDeleteMutation.mutate(recurrence.id)}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel variant="solid" aria-labelledby="todo-list-heading">
        <SectionHeading
          eyebrow="Shared with your household"
          title="Todos"
          titleId="todo-list-heading"
          aside={`${todos.length} ${todos.length === 1 ? "todo" : "todos"}`}
        />
        <div className={styles.filters}>
          <Field.Root>
            <Field.Label>Show</Field.Label>
            <OptionField
              options={[
                { value: "all", label: "Everyone's todos" },
                { value: "assigned", label: "Assigned to me" },
                { value: "unassigned", label: "Unassigned" },
              ]}
              value={assigneeFilter}
              onValueChange={(value) => setAssigneeFilter((value ?? "all") as AssigneeFilter)}
              aria-label="Filter by assignee"
            />
          </Field.Root>
          <Field.Root>
            <Field.Label>Status</Field.Label>
            <OptionField
              options={[
                { value: "all", label: "All statuses" },
                { value: "open", label: "Open" },
                { value: "completed", label: "Completed" },
                { value: "cancelled", label: "Cancelled" },
              ]}
              value={statusFilter}
              onValueChange={(value) => setStatusFilter((value ?? "all") as StatusFilter)}
              aria-label="Filter by status"
            />
          </Field.Root>
        </div>
        {todosQuery.isError ? (
          <p className={styles.empty} role="alert">
            Could not load todos. Please try again.
          </p>
        ) : todosQuery.isLoading ? (
          <p className={styles.empty}>Loading todos…</p>
        ) : todos.length === 0 ? (
          <p className={styles.empty}>{emptyMessage}</p>
        ) : (
          <ul className={styles.list}>
            {todos.map((todo) => (
              <li
                className={`${styles.row} ${todo.status !== "open" ? styles.closed : ""}`}
                key={todo.id}
              >
                <div className={styles.rowCopy}>
                  <div className={styles.rowTitle}>
                    <strong>{todo.title}</strong>
                    <span className={`${styles.status} ${styles[todo.status]}`}>
                      {statusLabel(todo.status)}
                    </span>
                  </div>
                  <span className={styles.rowMeta}>
                    {todo.due_date ? `Due ${formatDueDate(todo.due_date)}` : "No due date"}
                    <span aria-hidden="true">·</span>
                    {todo.assignee_name
                      ? todo.assignee_member_id === session.household?.member_id
                        ? "Assigned to you"
                        : `Assigned to ${todo.assignee_name}`
                      : "Unassigned"}
                    {todo.recurrence_id !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Recurring</span>
                      </>
                    )}
                  </span>
                  {todo.completed_at && (
                    <span className={styles.audit}>
                      Completed {formatDueDate(todo.completed_at.slice(0, 10))}
                    </span>
                  )}
                </div>
                <div className={styles.rowActions}>
                  <Button
                    variant="secondary"
                    type="button"
                    aria-label={`Edit ${todo.title}`}
                    onClick={() => editItem(todo)}
                  >
                    Edit
                  </Button>
                  {todo.status === "open" ? (
                    <>
                      <Button
                        type="button"
                        aria-label={`Complete ${todo.title}`}
                        disabled={statusMutation.isPending}
                        onClick={() =>
                          statusMutation.mutate({ todoID: todo.id, status: "completed" })
                        }
                      >
                        Complete
                      </Button>
                      <Button
                        variant="secondary"
                        type="button"
                        aria-label={`Cancel ${todo.title}`}
                        disabled={statusMutation.isPending}
                        onClick={() =>
                          statusMutation.mutate({ todoID: todo.id, status: "cancelled" })
                        }
                      >
                        Cancel
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="secondary"
                      type="button"
                      aria-label={`Reopen ${todo.title}`}
                      disabled={statusMutation.isPending}
                      onClick={() => statusMutation.mutate({ todoID: todo.id, status: "open" })}
                    >
                      Reopen
                    </Button>
                  )}
                  <Button
                    variant="danger"
                    type="button"
                    aria-label={`Remove ${todo.title}`}
                    disabled={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(todo.id)}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
