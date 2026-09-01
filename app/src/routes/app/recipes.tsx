import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { useSession } from "../../features/auth/use-session";
import { RecipesPanel } from "../../features/recipes/recipes";

export const Route = createFileRoute("/app/recipes")({
  component: function RecipesRoute() {
    const session = useSession();
    return (
      <>
        <PageHeader
          eyebrow="Cook together"
          title="Recipes"
          description="Keep the family favourites, their ingredients, preparation steps, servings, and reviews together."
        />
        <RecipesPanel memberID={session.membership?.id} />
      </>
    );
  },
});
