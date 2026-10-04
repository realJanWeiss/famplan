import { useAppForm } from "../../components/ui/use-app-form";
import { useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useHydrated } from "../../lib/use-hydrated";
import { Button } from "../../components/ui/button";
import { Form } from "../../components/ui/form";
import { Panel } from "../../components/ui/panel";
import { FormError, Kicker } from "../../components/ui/text";
import publicStyles from "../../components/layout/public-page.module.css";
import { McpConnections } from "./mcp-connections";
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
  const form = useAppForm({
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
          <form.AppField name="name">
            {(field) => (
              <field.Input
                label="Household name"
                required
                maxLength={100}
                disabled={!hydrated || create.isPending}
              />
            )}
          </form.AppField>
          <form.AppField name="timezone">
            {(field) => (
              <field.Input
                label="Timezone"
                required
                maxLength={100}
                disabled={!hydrated || create.isPending}
              />
            )}
          </form.AppField>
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
      <section className={styles.accountKeys} aria-label="Account MCP connections">
        <McpConnections />
      </section>
    </main>
  );
}
