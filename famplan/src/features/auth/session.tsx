import type { FormEvent } from "react";
import { Navigate } from "@tanstack/react-router";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { useSession } from "./use-session";

type LoginCardProps = {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  busy: boolean;
  error: boolean;
};

function LoginCard({ onSubmit, busy, error }: LoginCardProps) {
  return (
    <section className="login-card" aria-labelledby="login-heading">
      <p className="card-kicker">Welcome back</p>
      <h2 id="login-heading">Sign in to your household.</h2>
      <form className="login-form" onSubmit={onSubmit}>
        <Field.Root>
          <Field.Label>Username</Field.Label>
          <Field.Control name="username" autoComplete="username" required />
        </Field.Root>
        <Field.Root>
          <Field.Label>Password</Field.Label>
          <Field.Control name="password" type="password" autoComplete="current-password" required />
        </Field.Root>
        {error && (
          <p className="form-error" role="alert">
            That username or password was not recognised.
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </form>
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
      <LoginCard
        onSubmit={session.signIn}
        busy={session.loading}
        error={session.loginError || Boolean(session.token)}
      />
    );
  }
  return <Navigate to="/app" replace />;
}
