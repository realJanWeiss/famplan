import { useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Button } from "../ui/button";
import { BottomSheet } from "../ui/bottom-sheet";
import { Field } from "../ui/field";
import { OptionField } from "../ui/option-field";
import { Icon } from "../ui/icon";
import { Tabs } from "../ui/tabs";
import styles from "./app-shell.module.css";
import type { Household, User } from "../../features/auth/types";
import { useHydrated } from "../../lib/use-hydrated";

const navigation = [
  { label: "Today", to: "/app", icon: "today", paths: ["/app", "/app/todos"] },
  { label: "Meals", to: "/app/recipes", icon: "meals", paths: ["/app/recipes", "/app/meal-plan"] },
  { label: "Shop", to: "/app/shopping", icon: "shop", paths: ["/app/shopping"] },
  { label: "At home", to: "/app/inventory", icon: "home", paths: ["/app/inventory"] },
] as const;

function Navigation({ mobile = false }: { mobile?: boolean }) {
  const pathname = useRouterState({
    select: (state) => state.location.pathname.replace(/\/$/, ""),
  });
  return (
    <nav className={mobile ? styles.mobileNav : styles.nav} aria-label="Household sections">
      {navigation.map((item) => {
        const active = item.paths.some((path) => pathname === path);
        return (
          <Link
            className={styles.navLink}
            data-active={active || undefined}
            aria-current={active ? "page" : undefined}
            key={item.to}
            to={item.to}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function Brand({ className }: { className: string }) {
  return (
    <Link className={className} to="/app" aria-label="Famplan today">
      <span className={styles.brandMark} aria-hidden="true">
        f
      </span>
      <span className={styles.brandName}>famplan</span>
    </Link>
  );
}

type AppShellProps = {
  user: User;
  household: Household | null;
  households: Household[];
  role?: string;
  onSignOut: () => void;
  onHouseholdChange: (householdId: number) => void;
  children: ReactNode;
};

export function AppShell({
  user,
  household,
  households,
  role,
  onSignOut,
  onHouseholdChange,
  children,
}: AppShellProps) {
  const hydrated = useHydrated();
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className={styles.frame} inert={!hydrated}>
      <a className={styles.skipLink} href="#main-content">
        Skip to content
      </a>
      <aside className={styles.sidebar}>
        <Brand className={styles.brand} />
        <p className={styles.sidebarCaption}>A little less to think about.</p>
        <Navigation />
        <p className={styles.sidebarNote}>
          {household?.name ?? "Your account"}
          <br />
          <span>Your shared everyday.</span>
        </p>
      </aside>
      <div className={styles.main}>
        <header className={styles.topbar}>
          <Brand className={styles.mobileBrand} />
          <Button
            className={styles.householdButton}
            variant="secondary"
            type="button"
            aria-label="Household menu"
            onClick={() => setMenuOpen(true)}
          >
            <span className={styles.avatar}>{user.display_name.slice(0, 1)}</span>
            <span className={styles.menuLabel}>Household</span>
            <Icon name="menu" />
          </Button>
        </header>
        <main id="main-content" className={styles.content} tabIndex={-1}>
          {children}
        </main>
      </div>
      <Navigation mobile />
      <BottomSheet
        open={menuOpen}
        onOpenChange={setMenuOpen}
        title="Your household"
        description={`${user.display_name} · ${role ?? "Member"}`}
      >
        <div className={styles.menuContent}>
          <Field.Root>
            <Field.Label>Switch household</Field.Label>
            <OptionField
              id="household-select"
              aria-label="Switch household"
              options={households.map((item) => ({ value: item.id, label: item.name }))}
              value={household?.id ?? null}
              onValueChange={(value) => {
                if (value === null) return;
                onHouseholdChange(value);
                setMenuOpen(false);
              }}
            />
          </Field.Root>
          <nav className={styles.maintenanceNav} aria-label="Household maintenance">
            <Link to="/app/sharing" aria-label="Sharing" onClick={() => setMenuOpen(false)}>
              <strong>Sharing</strong>
              <span>Share recipes and products with other households</span>
              <Icon name="arrow" />
            </Link>
            <Link to="/app/products" onClick={() => setMenuOpen(false)}>
              <strong>Products</strong>
              <span>Names, units and archived products</span>
              <Icon name="arrow" />
            </Link>
            <Link to="/app/todos" onClick={() => setMenuOpen(false)}>
              <strong>All tasks</strong>
              <span>Jobs, recurring schedules and history</span>
              <Icon name="arrow" />
            </Link>
            <Link to="/app/shopping" onClick={() => setMenuOpen(false)}>
              <strong>Shopping lists</strong>
              <span>Choose or manage a list in Shop</span>
              <Icon name="arrow" />
            </Link>
            <Link to="/app/mcp" onClick={() => setMenuOpen(false)}>
              <strong>MCP access</strong>
              <span>Integrations and API keys</span>
              <Icon name="arrow" />
            </Link>
          </nav>
          <Button variant="secondary" type="button" onClick={onSignOut}>
            Sign out
          </Button>
        </div>
      </BottomSheet>
    </div>
  );
}

export function MealsNavigation({
  value,
  children,
}: {
  value: "recipes" | "week";
  children: ReactNode;
}) {
  return (
    <Tabs.Root value={value}>
      <Tabs.List className={styles.viewNav} aria-label="Meals views">
        <Tabs.Tab
          value="recipes"
          nativeButton={false}
          render={<Link to="/app/recipes" search={{}} />}
        >
          Recipes
        </Tabs.Tab>
        <Tabs.Tab
          value="week"
          nativeButton={false}
          render={<Link to="/app/meal-plan" search={{}} />}
        >
          This week
        </Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value={value}>{children}</Tabs.Panel>
    </Tabs.Root>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className={styles.pageHeader}>
      <div className={styles.pageHeaderCopy}>
        {eyebrow && <p className={styles.pageEyebrow}>{eyebrow}</p>}
        <h1 className={styles.pageTitle}>{title}</h1>
        {description && <p className={styles.pageDescription}>{description}</p>}
      </div>
      {action}
    </header>
  );
}

export function AppLoading() {
  return (
    <main className={styles.loading} aria-live="polite">
      <span className={styles.brandMark} aria-hidden="true">
        f
      </span>
      <p>Opening Famplan…</p>
    </main>
  );
}
