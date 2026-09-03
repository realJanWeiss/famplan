import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/app-shell";
import { Kicker } from "../../components/ui/text";
import { useSession } from "../../features/auth/use-session";
import styles from "./index.module.css";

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

const toneClassNames = {
  warm: styles.cardWarm,
  green: styles.cardGreen,
  blue: styles.cardBlue,
  yellow: styles.cardYellow,
  purple: styles.cardPurple,
  teal: styles.cardTeal,
};

const statusClassNames = {
  Planned: styles.statusPlanned,
  Ready: styles.statusReady,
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

        <section className={styles.overviewIntro} aria-labelledby="overview-heading">
          <div>
            <Kicker>Your household at a glance</Kicker>
            <h2 className={styles.overviewTitle} id="overview-heading">
              Everything has a place.
            </h2>
          </div>
          <p className={styles.overviewDescription}>
            Famplan is growing one focused workspace at a time. Start with products today, then make
            the rest of your household plan your own as each area comes online.
          </p>
        </section>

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
                <span className={`${styles.cardStatus} ${statusClassNames[workspace.status]}`}>
                  {workspace.status}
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
