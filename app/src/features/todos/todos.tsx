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
import { todoAssigneesQueryOptions, todosQueryOptions } from "./queries";
import { addTodo, editTodo, removeTodo, setTodoStatus } from "./server";
import type { Todo, TodoStatus } from "./service";
import styles from "./todos.module.css";

type TodoFormValues = {
  title: string;
  assigneeMemberID: string;
  dueDate: string;
  status: TodoStatus;
};

type AssigneeFilter = "all" | "assigned" | "unassigned";
type StatusFilter = "all" | TodoStatus;

function emptyTodoForm(): TodoFormValues {
  return { title: "", assigneeMemberID: "unassigned", dueDate: "", status: "open" };
}

function todoFormValues(todo: Todo): TodoFormValues {
  return {
    title: todo.title,
    assigneeMemberID:
      todo.assignee_member_id === null ? "unassigned" : String(todo.assignee_member_id),
    dueDate: todo.due_date ?? "",
    status: todo.status,
  };
}

function todoServerInput(values: TodoFormValues) {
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

export function TodosPanel() {
  const queryClient = useQueryClient();
  const session = useSession();
  const householdID = session.household?.id;
  const [assigneeFilter, setAssigneeFilter] = useState<AssigneeFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [editingTodoID, setEditingTodoID] = useState<number | null>(null);
  const todosQuery = useQuery(todosQueryOptions(householdID, assigneeFilter, statusFilter));
  const assigneesQuery = useQuery(todoAssigneesQueryOptions(householdID));
  const saveMutation = useMutation({
    mutationFn: (values: TodoFormValues) =>
      editingTodoID === null
        ? addTodo({ data: todoServerInput(values) })
        : editTodo({ data: { todoID: editingTodoID, ...todoServerInput(values) } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["todos"] });
      resetForm();
    },
  });
  const statusMutation = useMutation({
    mutationFn: ({ todoID, status }: { todoID: number; status: TodoStatus }) =>
      setTodoStatus({ data: { todoID, status } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["todos"] });
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (todoID: number) => removeTodo({ data: { todoID } }),
    onSuccess: (_data, todoID) => {
      void queryClient.invalidateQueries({ queryKey: ["todos"] });
      if (editingTodoID === todoID) resetForm();
    },
  });
  const form = useForm({
    defaultValues: emptyTodoForm(),
    onSubmit: ({ value }) => saveMutation.mutateAsync(value),
  });

  function resetForm() {
    setEditingTodoID(null);
    form.reset(emptyTodoForm());
  }

  function editItem(todo: Todo) {
    setEditingTodoID(todo.id);
    form.reset(todoFormValues(todo));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const todos = todosQuery.data?.todos ?? [];
  const assignees = assigneesQuery.data?.members ?? [];
  const error = saveMutation.error ?? statusMutation.error ?? deleteMutation.error;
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
          title={editingTodoID === null ? "New todo" : "Edit todo"}
          titleId="todo-editor-heading"
          aside="Share the jobs that keep home running."
        />

        <Form formApi={form} className={styles.form}>
          <form.Field name="title">
            {(field) => (
              <Field.Root className={styles.titleField}>
                <Field.Label>Todo</Field.Label>
                <Field.Control
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  placeholder="e.g. Book the dentist appointment"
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
                  options={assignees.map((member) => ({
                    value: String(member.id),
                    label:
                      member.id === session.household?.member_id
                        ? `${member.display_name} (you)`
                        : member.display_name,
                  })).concat([{ value: "unassigned", label: "Unassigned" }])}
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
                  onValueChange={(value) => field.handleChange((value ?? "open") as TodoStatus)}
                  onBlur={field.handleBlur}
                  aria-label="Status"
                />
              </Field.Root>
            )}
          </form.Field>
          {error instanceof Error && (
            <FormError className={styles.error}>{error.message}</FormError>
          )}
          <div className={styles.formActions}>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending
                ? "Saving…"
                : editingTodoID === null
                  ? "Add todo"
                  : "Save changes"}
            </Button>
            {editingTodoID !== null && (
              <Button type="button" variant="secondary" onClick={resetForm}>
                Cancel
              </Button>
            )}
          </div>
        </Form>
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
