import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "../ui/button";
import styles from "./app-shell.module.css";
import type { Household, User } from "../../features/auth/types";

const navigation = [
  { label: "Overview", to: "/app", icon: "⌂", exact: true },
  { label: "Meal plan", to: "/app/meal-plan", icon: "◷", exact: false },
  { label: "Recipes", to: "/app/recipes", icon: "♧", exact: false },
  { label: "Inventory", to: "/app/inventory", icon: "▣", exact: false },
  { label: "Shopping", to: "/app/shopping", icon: "🛒", exact: false },
  { label: "Todos", to: "/app/todos", icon: "✓", exact: false },
  { label: "Products", to: "/app/products", icon: "◉", exact: false },
] as const;

type AppShellProps = {
  user: User;
  household: Household;
  households: Household[];
  role?: string;
  onSignOut: () => void;
  onHouseholdChange: (householdId: number) => void;
  children: ReactNode;
};

function Navigation({ mobile = false }: { mobile?: boolean }) {
  return (
    <nav className={mobile ? styles.mobileNav : styles.nav} aria-label="Household sections">
      {!mobile && <p className={styles.navLabel}>Household</p>}
      {navigation.map((item) => (
        <Link
          activeOptions={item.exact === true ? { exact: true } : undefined}
          activeProps={{ "data-active": true }}
          className={styles.navLink}
          key={item.to}
          to={item.to}
        >
          <span className={styles.navIcon} aria-hidden="true">
            {item.icon}
          </span>
          <span>{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}

function initials(displayName: string) {
  return displayName
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function AppShell({
  user,
  household,
  households,
  role,
  onSignOut,
  onHouseholdChange,
  children,
}: AppShellProps) {
  return (
    <div className={styles.frame}>
      <aside className={styles.sidebar}>
        <Link className={styles.brand} to="/app" aria-label="Famplan overview">
          <span className={styles.brandMark} aria-hidden="true">
            f
          </span>
          <span className={styles.brandName}>Famplan</span>
        </Link>

        <div className={styles.household}>
          <label className={styles.householdLabel} htmlFor="household-select">
            Household
          </label>
          {households.length > 1 ? (
            <select
              className={styles.householdSelect}
              id="household-select"
              aria-label="Switch household"
              value={household.id}
              onChange={(event) => onHouseholdChange(Number(event.target.value))}
            >
              {households.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          ) : (
            <strong className={styles.householdName}>{household.name}</strong>
          )}
        </div>

        <Navigation />

        <p className={styles.sidebarFooter}>
          A calmer way to keep meals, supplies, and everyday jobs in sync.
        </p>
      </aside>

      <div className={styles.main}>
        <header className={styles.topbar}>
          <Link className={styles.mobileBrand} to="/app" aria-label="Famplan overview">
            <span className={styles.brandMark} aria-hidden="true">
              f
            </span>
            <span className={styles.brandName}>Famplan</span>
          </Link>
          <div className={styles.userArea}>
            <div className={styles.userIdentity}>
              <span className={styles.avatar} aria-hidden="true">
                {initials(user.display_name)}
              </span>
              <span className={styles.userDetails}>
                <strong className={styles.userName}>{user.display_name}</strong>
                <span className={styles.userRole}>{role ?? "Member"}</span>
              </span>
            </div>
            <Button
              className={styles.signOut}
              variant="secondary"
              type="button"
              onClick={onSignOut}
            >
              Sign out
            </Button>
          </div>
        </header>

        <main className={styles.content}>{children}</main>
      </div>

      <Navigation mobile />
    </div>
  );
}

type PageHeaderProps = {
  eyebrow: string;
  title: string;
  description?: string;
  action?: ReactNode;
};

export function PageHeader({ eyebrow, title, description, action }: PageHeaderProps) {
  return (
    <header className={styles.pageHeader}>
      <div className={styles.pageHeaderCopy}>
        <p className={styles.pageEyebrow}>{eyebrow}</p>
        <h1 className={styles.pageTitle}>{title}</h1>
        {description && <p className={styles.pageDescription}>{description}</p>}
      </div>
      {action}
    </header>
  );
}

export function AppLoading() {
  return (
    <main className="app-loading" aria-live="polite">
      <span className="loading-mark" aria-hidden="true">
        f
      </span>
      <p>Opening your household…</p>
    </main>
  );
}
