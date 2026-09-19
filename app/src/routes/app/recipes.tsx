import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { MealsNavigation, PageHeader } from "../../components/layout/app-shell";
import { useSession } from "../../features/auth/use-session";
import { RecipesPanel } from "../../features/recipes/recipes";

export const Route = createFileRoute("/app/recipes")({
  validateSearch: z.object({
    view: z.enum(["new", "edit", "detail", "cook"]).optional().catch(undefined),
    recipe: z.number().int().positive().optional().catch(undefined),
  }),
  component: function RecipesRoute() {
    const session = useSession();
    const search = Route.useSearch();
    return (
      <>
        <PageHeader
          eyebrow="Cook together"
          title="Meals"
          description="Find something good. Make room for it in your week."
        />
        <MealsNavigation />
        <RecipesPanel
          key={`${session.household?.id}:${search.recipe ?? "browse"}`}
          memberID={session.membership?.id}
          view={search.view}
          recipeID={search.recipe}
        />
      </>
    );
  },
});
