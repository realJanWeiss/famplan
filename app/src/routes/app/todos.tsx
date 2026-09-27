import { todosLoader } from "../../features/page-loaders";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { PageHeader } from "../../components/layout/app-shell";
import { TodosPanel } from "../../features/todos/todos";

export const Route = createFileRoute("/app/todos")({
  validateSearch: z.object({
    task: z.number().int().positive().optional().catch(undefined),
    create: z.boolean().optional().catch(undefined),
  }),
  loader: ({ context }) => todosLoader(context),
  component: function TodosRoute() {
    const search = Route.useSearch();
    return (
      <>
        <PageHeader title="Tasks" />
        <TodosPanel
          key={search.task ?? String(search.create)}
          initialTodoID={search.task}
          initiallyCreate={search.create}
        />
      </>
    );
  },
});
