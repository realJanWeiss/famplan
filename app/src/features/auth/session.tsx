import { Navigate } from "@tanstack/react-router";
import { useHydrated } from "../../lib/use-hydrated";
import { useForm } from "@tanstack/react-form";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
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

function LoginCard({ onSubmit, busy, error }: LoginCardProps) {
  const hydrated = useHydrated();
  const form = useForm({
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
          Sign in to your household.
        </h2>
      </div>
      <Form formApi={form} className={styles.loginForm}>
        <form.Field name="username">
          {(field) => (
            <Field.Root>
              <Field.Label>Username</Field.Label>
              <Field.Control
                name={field.name}
                value={field.state.value}
                onValueChange={field.handleChange}
                onBlur={field.handleBlur}
                autoComplete="username"
                disabled={!hydrated || busy}
                required
              />
            </Field.Root>
          )}
        </form.Field>
        <form.Field name="password">
          {(field) => (
            <Field.Root>
              <Field.Label>Password</Field.Label>
              <Field.Control
                name={field.name}
                value={field.state.value}
                onValueChange={field.handleChange}
                onBlur={field.handleBlur}
                type="password"
                autoComplete="current-password"
                disabled={!hydrated || busy}
                required
              />
            </Field.Root>
          )}
        </form.Field>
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
      <span>Checking your household session…</span>
    </section>
  );
}
