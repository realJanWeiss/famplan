import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { PageHeader } from "../../components/layout/app-shell";
import { TodosPanel } from "../../features/todos/todos";

export const Route = createFileRoute("/app/todos")({
  validateSearch: z.object({
    task: z.number().int().positive().optional().catch(undefined),
    create: z.boolean().optional().catch(undefined),
  }),
  component: function TodosRoute() {
    const search = Route.useSearch();
    return (
      <>
        <PageHeader
          eyebrow="Keep life moving"
          title="Tasks"
          description="A little less to remember, together."
        />
        <TodosPanel
          key={search.task ?? String(search.create)}
          initialTodoID={search.task}
          initiallyCreate={search.create}
        />
      </>
    );
  },
});
