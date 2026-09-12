import { createFileRoute, redirect } from "@tanstack/react-router";
import { Kicker } from "../components/ui/text";
import styles from "../components/layout/public-page.module.css";
import { LoginOrSession } from "../features/auth/session";
import { meQueryOptions } from "../features/auth/queries";
import { useHealth } from "../features/system/health";

export const Route = createFileRoute("/")({
  headers: () => ({ "Cache-Control": "private, no-store" }),
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.query(meQueryOptions);
    if (me) {
      throw redirect({ to: "/app" });
    }
  },
  component: function IndexRoute() {
    const health = useHealth();

    return (
      <main className={styles.shell}>
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Family life planning</p>
            <h1 className={styles.title}>Famplan</h1>
          </div>
          <span className={styles.statusPill} data-status={health.isSuccess ? "ready" : "waiting"}>
            <span className={styles.statusDot} aria-hidden="true" />
            {health.isSuccess ? "Ready" : "Connecting"}
          </span>
        </header>

        <LoginOrSession />

        <section className={styles.welcomeCard} aria-labelledby="welcome-heading">
          <Kicker>Your household, in sync</Kicker>
          <h2 className={styles.welcomeTitle} id="welcome-heading">
            Make room for what matters.
          </h2>
          <p className={styles.welcomeDescription}>
            Recipes, meals, groceries, inventory, and todos will live in one calm place for the
            whole family.
          </p>
        </section>

        <section className={styles.featureGrid} aria-label="Famplan areas">
          <article className={`${styles.featureCard} ${styles.featureCardWarm}`}>
            <span className={styles.featureIcon} aria-hidden="true">
              🍲
            </span>
            <h3 className={styles.featureCardTitle}>Meals</h3>
            <p className={styles.featureCardDescription}>
              Plan the week and keep favorite recipes close.
            </p>
          </article>
          <article className={`${styles.featureCard} ${styles.featureCardGreen}`}>
            <span className={styles.featureIcon} aria-hidden="true">
              🛒
            </span>
            <h3 className={styles.featureCardTitle}>Groceries</h3>
            <p className={styles.featureCardDescription}>
              Know what to buy and what is already at home.
            </p>
          </article>
          <article className={`${styles.featureCard} ${styles.featureCardBlue}`}>
            <span className={styles.featureIcon} aria-hidden="true">
              ✓
            </span>
            <h3 className={styles.featureCardTitle}>Todos</h3>
            <p className={styles.featureCardDescription}>
              Share the small jobs that keep life moving.
            </p>
          </article>
        </section>

        <footer className={styles.footer}>
          <span>Famplan MVP</span>
          <span>{health.isError ? "API unavailable" : "Household tools are coming together"}</span>
        </footer>
      </main>
    );
  },
});
