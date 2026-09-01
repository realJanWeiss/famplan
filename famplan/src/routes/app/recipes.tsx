import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { useSession } from "../../features/auth/use-session";
import { RecipesPanel } from "../../features/recipes/recipes";

export const Route = createFileRoute("/app/recipes")({
  component: function RecipesRoute() {
    const session = useSession();
    if (!session.token) {
      return null;
    }
    return (
      <>
        <PageHeader
          eyebrow="Cook together"
          title="Recipes"
          description="Keep the family favourites, their ingredients, preparation steps, servings, and reviews together."
        />
        <RecipesPanel token={session.token} memberID={session.membership?.id} />
      </>
    );
  },
});
