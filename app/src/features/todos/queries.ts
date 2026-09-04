import { queryOptions } from "@tanstack/react-query";
import { getTodoAssignees, getTodoRecurrences, getTodos } from "./server";

export function todosQueryOptions(
  householdID: number | undefined,
  assigneeFilter: "all" | "assigned" | "unassigned",
  statusFilter: "all" | "open" | "completed" | "cancelled",
) {
  return queryOptions({
    queryKey: ["todos", householdID, assigneeFilter, statusFilter],
    queryFn: () => getTodos({ data: { assigneeFilter, statusFilter } }),
    enabled: householdID !== undefined,
  });
}

export function todoAssigneesQueryOptions(householdID: number | undefined) {
  return queryOptions({
    queryKey: ["todo-assignees", householdID],
    queryFn: getTodoAssignees,
    enabled: householdID !== undefined,
  });
}

export function todoRecurrencesQueryOptions(householdID: number | undefined) {
  return queryOptions({
    queryKey: ["todo-recurrences", householdID],
    queryFn: getTodoRecurrences,
    enabled: householdID !== undefined,
  });
}
