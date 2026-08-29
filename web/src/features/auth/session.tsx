import type { FormEvent } from "react";
import type { User } from "../../api/client";
import { ProductsPanel } from "../products/products";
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
        <label>
          Username
          <input name="username" autoComplete="username" required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && (
          <p className="form-error" role="alert">
            That username or password was not recognised.
          </p>
        )}
        <button type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </section>
  );
}

type HouseholdCardProps = {
  user?: User;
  household?: { name: string; timezone: string };
  role?: string;
  onSignOut: () => void;
};

export function SessionCard({ user, household, role, onSignOut }: HouseholdCardProps) {
  if (!user || !household) {
    return null;
  }
  return (
    <section className="session-card" aria-labelledby="household-heading">
      <div>
        <p className="card-kicker">Signed in as {user.display_name}</p>
        <h2 id="household-heading">{household.name}</h2>
        <p>
          {household.timezone} · {role ?? "member"}
        </p>
      </div>
      <button className="button-secondary" type="button" onClick={onSignOut}>
        Sign out
      </button>
    </section>
  );
}

export function LoginOrSession() {
  const session = useSession();
  if (session.needsLogin) {
    return (
      <LoginCard
        onSubmit={session.signIn}
        busy={session.loading}
        error={session.loginError || Boolean(session.token)}
      />
    );
  }
  return (
    <>
      <SessionCard
        user={session.user}
        household={session.household}
        role={session.membership?.role}
        onSignOut={session.signOut}
      />
      <ProductsPanel token={session.token!} />
    </>
  );
}
