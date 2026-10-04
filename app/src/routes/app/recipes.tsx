import { recipesLoader } from "../../features/page-loaders";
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
  loader: ({ context }) => recipesLoader(context),
  component: function RecipesRoute() {
    const session = useSession();
    const search = Route.useSearch();
    return (
      <>
        <PageHeader title="Meals" eyebrow={session.household?.name} />
        <MealsNavigation value="recipes">
          <RecipesPanel
            key={`${session.household?.id}:${search.recipe ?? "browse"}`}
            userID={session.user?.id}
            view={search.view}
            recipeID={search.recipe}
          />
        </MealsNavigation>
      </>
    );
  },
});
