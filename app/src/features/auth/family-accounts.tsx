import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Form } from "../../components/ui/form";
import { Panel } from "../../components/ui/panel";
import { FormError } from "../../components/ui/text";
import { useAppForm } from "../../components/ui/use-app-form";
import { useHydrated } from "../../lib/use-hydrated";
import styles from "./session.module.css";
import type { Household } from "./types";

export function FamilyAccounts({ household }: { household: Household }) {
  const hydrated = useHydrated();
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string }>();
  const form = useAppForm({
    defaultValues: { username: "", displayName: "", password: "" },
    onSubmit: async ({ value }) => {
      setFeedback(undefined);
      try {
        const response = await fetch("/api/users", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Famplan-Household-Id": String(household.id),
          },
          body: JSON.stringify({
            username: value.username,
            display_name: value.displayName,
            password: value.password,
          }),
        });
        if (response.status !== 201) {
          const messages: Record<number, string> = {
            400: "Check the account details and try again.",
            401: "Sign in again before creating an account.",
            403: "You don’t have permission to create accounts for this household.",
          };
          const message = messages[response.status] ?? "Could not create the account. Try again.";
          const detail = response.status === 409 ? await response.json().catch(() => null) : null;
          setFeedback({
            type: "error",
            text:
              detail?.error?.message === "username is already in use"
                ? "That username is already in use. Choose another."
                : message,
          });
          return;
        }

        form.reset();
        setFeedback({ type: "success", text: "Family member account created." });
      } catch {
        setFeedback({ type: "error", text: "Could not confirm account creation. Try again." });
      }
    },
  });

  return (
    <Panel aria-labelledby="family-accounts-heading">
      <h2 id="family-accounts-heading">Family accounts</h2>
      <p>
        Create a member account for <strong>{household.name}</strong>. They can sign in with the
        username and initial password you choose.
      </p>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(submitting) => (
          <Form formApi={form} className={styles.loginForm} method="post">
            <form.AppField name="displayName">
              {(field) => (
                <field.Input
                  label="Display name"
                  required
                  maxLength={100}
                  disabled={!hydrated || submitting}
                />
              )}
            </form.AppField>
            <form.AppField name="username">
              {(field) => (
                <field.Input
                  label="Username"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  minLength={3}
                  maxLength={30}
                  pattern="[a-zA-Z0-9_.]+"
                  description="3–30 letters, numbers, underscores, or periods."
                  disabled={!hydrated || submitting}
                />
              )}
            </form.AppField>
            <form.AppField name="password">
              {(field) => (
                <field.Input
                  label="Initial password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={12}
                  maxLength={128}
                  description="Use at least 12 characters."
                  disabled={!hydrated || submitting}
                />
              )}
            </form.AppField>
            <Button type="submit" disabled={!hydrated || submitting}>
              {submitting ? "Creating…" : "Create family account"}
            </Button>
            {feedback?.type === "error" && <FormError>{feedback.text}</FormError>}
            <output>{feedback?.type === "success" ? feedback.text : ""}</output>
          </Form>
        )}
      </form.Subscribe>
    </Panel>
  );
}
