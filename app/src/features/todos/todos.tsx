import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { BottomSheet } from "../../components/ui/bottom-sheet";
import { ConfirmationDialog } from "../../components/ui/confirmation-dialog";
import { Icon } from "../../components/ui/icon";
import { Button } from "../../components/ui/button";
import createActionStyles from "../../components/ui/list-create-action.module.css";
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
  return new Intl.DateTimeFormat("en-US", {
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

export function TodosPanel({
  initialTodoID,
  initiallyCreate = false,
}: {
  initialTodoID?: number;
  initiallyCreate?: boolean;
}) {
  const session = useSession();
  const initialQuery = useQuery({
    ...todosQueryOptions(session.household?.id, "all", "all"),
    enabled: !!initialTodoID && !!session.household,
  });
  if (initialTodoID && initialQuery.isPending) return <output>Loading task…</output>;
  if (initialTodoID && initialQuery.isError)
    return <FormError>Could not load this task. Please reload to try again.</FormError>;
  const initialTodo = initialQuery.data?.todos.find((task) => task.id === initialTodoID);
  if (initialTodoID && !initialTodo) return <p>This task is no longer available.</p>;
  return <TodosWorkspace initialTodo={initialTodo} initiallyCreate={initiallyCreate} />;
}

function TodosWorkspace({
  initialTodo,
  initiallyCreate,
}: {
  initialTodo?: Todo;
  initiallyCreate: boolean;
}) {
  const queryClient = useQueryClient();
  const session = useSession();
  const householdID = session.household?.id;
  const [assigneeFilter, setAssigneeFilter] = useState<AssigneeFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("open");
  const [editorOpen, setEditorOpen] = useState(initiallyCreate || !!initialTodo);
  const [schedulesOpen, setSchedulesOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<{
    id: number;
    title: string;
    recurring: boolean;
  } | null>(null);
  const [editingTodoID, setEditingTodoID] = useState<number | null>(initialTodo?.id ?? null);
  const [editingRecurrenceID, setEditingRecurrenceID] = useState<number | null>(null);
  const todosQuery = useQuery(todosQueryOptions(householdID, assigneeFilter, statusFilter));
  const assigneesQuery = useQuery(todoAssigneesQueryOptions(householdID));
  const recurrencesQuery = useQuery(todoRecurrencesQueryOptions(householdID));
  const editorSaveMutation = useMutation({
    mutationFn: async (values: TodoEditorValues) => {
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
    defaultValues: initialTodo ? todoEditorValues(initialTodo) : emptyEditor(),
    onSubmit: ({ value }) => editorSaveMutation.mutateAsync(value),
  });

  function resetEditor() {
    setEditingTodoID(null);
    setEditingRecurrenceID(null);
    setEditorOpen(false);
    editorSaveMutation.reset();
    form.reset(emptyEditor(), { keepDefaultValues: true });
  }

  function editItem(todo: Todo) {
    setEditingRecurrenceID(null);
    setEditingTodoID(todo.id);
    form.reset(todoEditorValues(todo), { keepDefaultValues: true });
    editorSaveMutation.reset();
    setEditorOpen(true);
  }

  function editRecurrence(recurrence: TodoRecurrence) {
    setEditingTodoID(null);
    setEditingRecurrenceID(recurrence.id);
    form.reset(recurrenceEditorValues(recurrence), { keepDefaultValues: true });
    editorSaveMutation.reset();
    setEditorOpen(true);
  }

  const todos = todosQuery.data?.todos ?? [];
  const assignees = assigneesQuery.data?.members ?? [];
  const recurrences = recurrencesQuery.data?.recurrences ?? [];
  const error = editorSaveMutation.error ?? statusMutation.error;
  const isEditing = editingTodoID !== null || editingRecurrenceID !== null;
  const canEdit = assignees.length > 0;
  const emptyMessage =
    assigneeFilter === "assigned"
      ? "No tasks are assigned to you."
      : assigneeFilter === "unassigned"
        ? "No unassigned tasks."
        : statusFilter === "all"
          ? "No tasks yet. Add a task when something needs doing."
          : `No ${statusLabel(statusFilter).toLowerCase()} tasks.`;

  function confirmRemoval(target: NonNullable<typeof removeTarget>) {
    deleteMutation.reset();
    recurrenceDeleteMutation.reset();
    setRemoveTarget(target);
  }

  const removalConfirmation = (
    <ConfirmationDialog
      open={removeTarget !== null}
      onOpenChange={(open) => {
        if (!open) setRemoveTarget(null);
      }}
      title={removeTarget?.recurring ? "Remove recurring schedule?" : "Remove task?"}
      description={
        removeTarget?.recurring
          ? "This permanently removes the schedule and all its tasks, including completed history. Pause the schedule to keep its history."
          : "This removes the task permanently."
      }
      confirmLabel="Remove"
      cancelLabel="Keep it"
      pendingLabel="Removing…"
      pending={deleteMutation.isPending || recurrenceDeleteMutation.isPending}
      error={
        (deleteMutation.error || recurrenceDeleteMutation.error) &&
        "Could not remove it. Please try again."
      }
      onConfirm={async () => {
        if (!removeTarget) return;
        try {
          if (removeTarget.recurring) await recurrenceDeleteMutation.mutateAsync(removeTarget.id);
          else await deleteMutation.mutateAsync(removeTarget.id);
          setRemoveTarget(null);
        } catch {
          // Keep the confirmation and mutation error visible for a retry.
        }
      }}
    >
      <p>{removeTarget?.title}</p>
    </ConfirmationDialog>
  );

  return (
    <div className={`${styles.workspace} ${createActionStyles.withAction}`}>
      <div className={styles.toolbar}>
        <Button type="button" variant="secondary" onClick={() => setSchedulesOpen(true)}>
          Recurring schedules · {recurrences.length}
        </Button>
        <Button
          className={createActionStyles.action}
          type="button"
          onClick={() => {
            resetEditor();
            setEditorOpen(true);
          }}
        >
          <Icon name="plus" /> Add task
        </Button>
      </div>
      {error instanceof Error && !editorOpen && <FormError>{error.message}</FormError>}
      <BottomSheet
        open={editorOpen}
        onOpenChange={(open) => {
          if (!open && !editorSaveMutation.isPending) resetEditor();
        }}
        title={
          editingRecurrenceID !== null
            ? "Edit recurring task"
            : editingTodoID !== null
              ? "Task details"
              : "Add a task"
        }
        description="One job, or a routine that repeats."
        footer={
          <div className={styles.formActions}>
            <Button
              type="button"
              variant="secondary"
              disabled={editorSaveMutation.isPending}
              onClick={resetEditor}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="task-editor"
              disabled={editorSaveMutation.isPending || !canEdit}
            >
              {editorSaveMutation.isPending ? "Saving…" : isEditing ? "Save changes" : "Add task"}
            </Button>
          </div>
        }
      >
        <Form id="task-editor" formApi={form} className={styles.editorForm}>
          <form.Field name="title">
            {(field) => (
              <Field.Root className={styles.titleField}>
                <Field.Label>Task</Field.Label>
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
          {isEditing && (
            <Button
              type="button"
              variant="danger"
              onClick={() =>
                confirmRemoval({
                  id: (editingTodoID ?? editingRecurrenceID)!,
                  title: form.getFieldValue("title"),
                  recurring: editingRecurrenceID !== null,
                })
              }
            >
              Remove {editingRecurrenceID !== null ? "schedule" : "task"}
            </Button>
          )}
        </Form>
        {!schedulesOpen && removalConfirmation}
      </BottomSheet>
      <BottomSheet
        open={schedulesOpen}
        onOpenChange={setSchedulesOpen}
        title="Recurring schedules"
        description="Only the next occurrence is added. Pausing a schedule keeps its history."
      >
        <Panel variant="solid" aria-labelledby="todo-recurrence-heading">
          <SectionHeading
            eyebrow="On repeat"
            title="Recurring schedules"
            titleId="todo-recurrence-heading"
            aside={`${recurrences.length} ${recurrences.length === 1 ? "schedule" : "schedules"}`}
          />
          {recurrencesQuery.isError ? (
            <p className={styles.empty} role="alert">
              Could not load recurring tasks. Please try again.
            </p>
          ) : recurrencesQuery.isLoading ? (
            <p className={styles.empty}>Loading recurring tasks…</p>
          ) : recurrences.length === 0 ? (
            <p className={styles.empty}>No recurring tasks yet.</p>
          ) : (
            <ul className={styles.list}>
              {recurrences.map((recurrence) => (
                <li className={styles.row} key={recurrence.id}>
                  <div className={styles.rowCopy}>
                    <div className={styles.rowTitle}>
                      <strong>{recurrence.title}</strong>
                      <span
                        className={`${styles.status} ${recurrence.active ? styles.active : ""}`}
                      >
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
                      onClick={() => {
                        setSchedulesOpen(false);
                        editRecurrence(recurrence);
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="danger"
                      type="button"
                      aria-label={`Remove recurring ${recurrence.title}`}
                      disabled={recurrenceDeleteMutation.isPending}
                      onClick={() =>
                        confirmRemoval({
                          id: recurrence.id,
                          title: recurrence.title,
                          recurring: true,
                        })
                      }
                    >
                      Remove
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        {schedulesOpen && removalConfirmation}
      </BottomSheet>

      <Panel variant="solid" aria-labelledby="todo-list-heading">
        <SectionHeading
          eyebrow="Shared with your household"
          title="Tasks"
          titleId="todo-list-heading"
          aside={`${todos.length} ${todos.length === 1 ? "task" : "tasks"}`}
        />
        <div className={styles.filters}>
          <Field.Root>
            <Field.Label>Show</Field.Label>
            <OptionField
              options={[
                { value: "all", label: "Everyone’s tasks" },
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
            Could not load tasks. Please try again.
          </p>
        ) : todosQuery.isLoading ? (
          <p className={styles.empty}>Loading tasks…</p>
        ) : todos.length === 0 ? (
          <p className={styles.empty}>{emptyMessage}</p>
        ) : (
          <ul className={styles.list}>
            {todos.map((todo) => (
              <li
                className={`${styles.row} ${todo.status !== "open" ? styles.closed : ""}`}
                key={todo.id}
              >
                <Button
                  variant="secondary"
                  type="button"
                  className={styles.completeButton}
                  aria-label={`${todo.status === "open" ? "Complete" : "Reopen"} ${todo.title}`}
                  disabled={statusMutation.isPending}
                  onClick={() =>
                    statusMutation.mutate({
                      todoID: todo.id,
                      status: todo.status === "open" ? "completed" : "open",
                    })
                  }
                >
                  {todo.status === "open" ? (
                    <span className={styles.emptyCheck} />
                  ) : (
                    <Icon name="check" />
                  )}
                </Button>
                <button
                  className={styles.rowCopy}
                  type="button"
                  aria-label={`Edit ${todo.title}`}
                  onClick={() => editItem(todo)}
                >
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
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
