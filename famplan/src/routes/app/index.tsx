import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { useSession } from "../../features/auth/use-session";

const workspaces = [
  {
    title: "Meal plan",
    description: "Shape the days ahead around breakfast, lunch, and dinner.",
    icon: "◷",
    to: "/app/meal-plan",
    status: "Planned",
    tone: "warm",
  },
  {
    title: "Recipes",
    description: "Keep the family favourites, ingredients, and steps together.",
    icon: "♧",
    to: "/app/recipes",
    status: "Planned",
    tone: "green",
  },
  {
    title: "Inventory",
    description: "Know what is already at home and what is nearing its expiry.",
    icon: "▣",
    to: "/app/inventory",
    status: "Planned",
    tone: "blue",
  },
  {
    title: "Shopping",
    description: "Turn the next shop into a shared, checkable list.",
    icon: "🛒",
    to: "/app/shopping",
    status: "Planned",
    tone: "yellow",
  },
  {
    title: "Todos",
    description: "Share the small jobs that keep everyday life moving.",
    icon: "✓",
    to: "/app/todos",
    status: "Planned",
    tone: "purple",
  },
  {
    title: "Products",
    description: "Maintain the household products used across your planning.",
    icon: "◉",
    to: "/app/products",
    status: "Ready",
    tone: "teal",
  },
] as const;

export const Route = createFileRoute("/app/")({
  component: function OverviewRoute() {
    const session = useSession();
    const firstName = session.user?.display_name.split(" ")[0] ?? "there";

    return (
      <>
        <PageHeader
          eyebrow={session.household?.name ?? "Your household"}
          title={`Good to see you, ${firstName}.`}
          description="Choose a workspace to keep one part of family life moving together."
        />

        <section className="overview-intro" aria-labelledby="overview-heading">
          <div>
            <p className="card-kicker">Your household at a glance</p>
            <h2 id="overview-heading">Everything has a place.</h2>
          </div>
          <p>
            Famplan is growing one focused workspace at a time. Start with products today, then make
            the rest of your household plan your own as each area comes online.
          </p>
        </section>

        <section className="workspace-grid" aria-label="Household workspaces">
          {workspaces.map((workspace) => (
            <Link
              className={`workspace-card workspace-card--${workspace.tone}`}
              key={workspace.to}
              to={workspace.to}
            >
              <span className="workspace-card__topline">
                <span className="workspace-card__icon" aria-hidden="true">
                  {workspace.icon}
                </span>
                <span
                  className={`workspace-card__status workspace-card__status--${workspace.status.toLowerCase()}`}
                >
                  {workspace.status}
                </span>
              </span>
              <span className="workspace-card__title">{workspace.title}</span>
              <span className="workspace-card__description">{workspace.description}</span>
              <span className="workspace-card__arrow" aria-hidden="true">
                →
              </span>
            </Link>
          ))}
        </section>
      </>
    );
  },
});
