import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { TodosPanel } from "../../features/todos/todos";

export const Route = createFileRoute("/app/todos")({
  component: function TodosRoute() {
    return (
      <>
        <PageHeader
          eyebrow="Keep life moving"
          title="Todos"
          description="Share the jobs, reminders, and household maintenance that belong to everyone."
        />
        <TodosPanel />
      </>
    );
  },
});
