import { useAppForm } from "../../components/ui/use-app-form";
import { Navigate } from "@tanstack/react-router";
import { useHydrated } from "../../lib/use-hydrated";
import { Button } from "../../components/ui/button";
import { Form } from "../../components/ui/form";
import { Panel } from "../../components/ui/panel";
import { Kicker, FormError } from "../../components/ui/text";
import { useSession, type LoginFormValues } from "./use-session";
import styles from "./session.module.css";

type LoginCardProps = {
  onSubmit: (values: LoginFormValues) => void;
  busy: boolean;
  error: boolean;
};

export function LoginCard({ onSubmit, busy, error }: LoginCardProps) {
  const hydrated = useHydrated();
  const form = useAppForm({
    defaultValues: {
      username: "",
      password: "",
    },
    onSubmit: ({ value }) => onSubmit(value),
  });

  return (
    <Panel className={styles.loginCard} aria-labelledby="login-heading">
      <div>
        <Kicker>Welcome back</Kicker>
        <h2 className={styles.loginTitle} id="login-heading">
          Sign in to Famplan.
        </h2>
      </div>
      <Form formApi={form} className={styles.loginForm}>
        <form.AppField name="username">
          {(field) => (
            <field.Input
              label="Username"
              autoComplete="username"
              disabled={!hydrated || busy}
              required
            />
          )}
        </form.AppField>
        <form.AppField name="password">
          {(field) => (
            <field.Input
              label="Password"
              type="password"
              autoComplete="current-password"
              disabled={!hydrated || busy}
              required
            />
          )}
        </form.AppField>
        {error && <FormError>That username or password was not recognised.</FormError>}
        <Button type="submit" disabled={!hydrated || busy}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </Form>
    </Panel>
  );
}

export function LoginOrSession() {
  const session = useSession();
  if (session.checkingSession) {
    return <SessionLoading />;
  }
  if (session.needsLogin) {
    return (
      <LoginCard onSubmit={session.signIn} busy={session.loading} error={session.loginError} />
    );
  }
  return <Navigate to="/app" replace />;
}

function SessionLoading() {
  return (
    <section className={styles.sessionLoading} aria-live="polite">
      <span className={styles.sessionLoadingDot} aria-hidden="true" />
      <span>Checking your session…</span>
    </section>
  );
}
