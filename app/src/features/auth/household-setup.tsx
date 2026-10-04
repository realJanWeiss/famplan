import { useEffect } from "react";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useHydrated } from "../../lib/use-hydrated";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Form } from "../../components/ui/form";
import { Panel } from "../../components/ui/panel";
import { FormError, Kicker } from "../../components/ui/text";
import publicStyles from "../../components/layout/public-page.module.css";
import { ApiKeysPanel } from "./api-keys";
import { meQueryOptions } from "./queries";
import { addHousehold } from "./server";
import type { User } from "./types";
import styles from "./session.module.css";

function localTimezone() {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function HouseholdSetup({
  user,
  onSignOut,
}: {
  user: User;
  onSignOut: () => Promise<void>;
}) {
  const hydrated = useHydrated();
  const queryClient = useQueryClient();
  const router = useRouter();
  const create = useMutation({
    mutationFn: (data: { name: string; timezone: string }) => addHousehold({ data }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: meQueryOptions.queryKey });
      await router.invalidate();
      await router.navigate({ to: "/app" });
    },
  });
  const form = useForm({
    defaultValues: { name: "", timezone: "UTC" },
    onSubmit: ({ value }) => create.mutate(value),
  });

  useEffect(() => {
    form.setFieldValue("timezone", localTimezone());
  }, [form]);

  return (
    <main className={publicStyles.shell}>
      <header className={publicStyles.header}>
        <div>
          <Kicker>Signed in as {user.display_name}</Kicker>
          <h1 className={publicStyles.title}>Famplan</h1>
        </div>
        <Button variant="secondary" onClick={onSignOut} disabled={!hydrated}>
          Sign out
        </Button>
      </header>
      <Panel className={styles.loginCard}>
        <div>
          <h2 className={styles.loginTitle}>Create your household</h2>
          <p>
            Your account is ready. Create a household or ask a household administrator to add you.
          </p>
        </div>
        <Form formApi={form} className={styles.loginForm}>
          <form.Field name="name">
            {(field) => (
              <Field.Root>
                <Field.Label>Household name</Field.Label>
                <Field.Control
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  required
                  maxLength={100}
                  disabled={!hydrated || create.isPending}
                />
              </Field.Root>
            )}
          </form.Field>
          <form.Field name="timezone">
            {(field) => (
              <Field.Root>
                <Field.Label>Timezone</Field.Label>
                <Field.Control
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  required
                  maxLength={100}
                  disabled={!hydrated || create.isPending}
                />
              </Field.Root>
            )}
          </form.Field>
          <Button type="submit" disabled={!hydrated || create.isPending}>
            {create.isPending ? "Creating…" : "Create household"}
          </Button>
          {create.isError && (
            <FormError>
              Could not create your household. Check the name and timezone and try again.
            </FormError>
          )}
        </Form>
      </Panel>
      <section className={styles.accountKeys} aria-label="Account API keys">
        <ApiKeysPanel />
      </section>
    </main>
  );
}
