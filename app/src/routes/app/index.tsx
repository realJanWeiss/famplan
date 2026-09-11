import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { useSession } from "../../features/auth/use-session";
import styles from "./index.module.css";

const workspaces = [
  {
    title: "Meal plan",
    description: "Shape the days ahead around breakfast, lunch, and dinner.",
    icon: "◷",
    to: "/app/meal-plan",
    tone: "warm",
  },
  {
    title: "Recipes",
    description: "Keep the family favourites, ingredients, and steps together.",
    icon: "♧",
    to: "/app/recipes",
    tone: "green",
  },
  {
    title: "Inventory",
    description: "Know what is already at home and what is nearing its expiry.",
    icon: "▣",
    to: "/app/inventory",
    tone: "blue",
  },
  {
    title: "Shopping",
    description: "Turn the next shop into a shared, checkable list.",
    icon: "🛒",
    to: "/app/shopping",
    tone: "yellow",
  },
  {
    title: "Todos",
    description: "Share the small jobs that keep everyday life moving.",
    icon: "✓",
    to: "/app/todos",
    tone: "purple",
  },
  {
    title: "Products",
    description: "Maintain the household products used across your planning.",
    icon: "◉",
    to: "/app/products",
    tone: "teal",
  },
] as const;

const toneClassNames = {
  warm: styles.cardWarm,
  green: styles.cardGreen,
  blue: styles.cardBlue,
  yellow: styles.cardYellow,
  purple: styles.cardPurple,
  teal: styles.cardTeal,
};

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

        <section className={styles.workspaceGrid} aria-label="Household workspaces">
          {workspaces.map((workspace) => (
            <Link
              className={`${styles.workspaceCard} ${toneClassNames[workspace.tone]}`}
              key={workspace.to}
              to={workspace.to}
            >
              <span className={styles.cardTopline}>
                <span className={styles.cardIcon} aria-hidden="true">
                  {workspace.icon}
                </span>
              </span>
              <span className={styles.cardTitle}>{workspace.title}</span>
              <span className={styles.cardDescription}>{workspace.description}</span>
              <span className={styles.cardArrow} aria-hidden="true">
                →
              </span>
            </Link>
          ))}
        </section>
      </>
    );
  },
});
