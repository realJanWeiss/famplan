import { Navigate } from "@tanstack/react-router";
import { useForm } from "@tanstack/react-form";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Form } from "../../components/ui/form";
import { useSession, type LoginFormValues } from "./use-session";

type LoginCardProps = {
  onSubmit: (values: LoginFormValues) => void;
  busy: boolean;
  error: boolean;
};

function LoginCard({ onSubmit, busy, error }: LoginCardProps) {
  const form = useForm({
    defaultValues: {
      username: "",
      password: "",
    },
    onSubmit: ({ value }) => onSubmit(value),
  });

  return (
    <section className="login-card" aria-labelledby="login-heading">
      <p className="card-kicker">Welcome back</p>
      <h2 id="login-heading">Sign in to your household.</h2>
      <Form formApi={form} className="login-form">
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
                required
              />
            </Field.Root>
          )}
        </form.Field>
        {error && (
          <p className="form-error" role="alert">
            That username or password was not recognised.
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </Form>
    </section>
  );
}

export function LoginOrSession() {
  const session = useSession();
  if (session.checkingSession) {
    return (
      <section className="session-loading" aria-live="polite">
        <span className="session-loading__dot" aria-hidden="true" />
        <span>Checking your household session…</span>
      </section>
    );
  }
  if (session.needsLogin) {
    return (
      <LoginCard onSubmit={session.signIn} busy={session.loading} error={session.loginError} />
    );
  }
  return <Navigate to="/app" replace />;
}
