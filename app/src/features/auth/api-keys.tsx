import { useForm, useSelector } from "@tanstack/react-form";
import { Form } from "../../components/ui/form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useHydrated } from "../../lib/use-hydrated";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Panel } from "../../components/ui/panel";
import { FormError } from "../../components/ui/text";
import { addApiKey, getApiKeys, removeApiKey } from "./server";
import styles from "./api-keys.module.css";

type IssuedKey = {
  name: string;
  secret: string;
  expires_at: string;
};

export function ApiKeysPanel() {
  const hydrated = useHydrated();
  const queryClient = useQueryClient();
  const [issuedKey, setIssuedKey] = useState<IssuedKey | null>(null);
  const [copied, setCopied] = useState(false);
  const keys = useQuery({
    queryKey: ["api-keys"],
    queryFn: () => getApiKeys(),
  });
  const createMutation = useMutation({
    mutationFn: (name: string) => addApiKey({ data: { name } }),
    onSuccess: async (result) => {
      setIssuedKey(result);
      form.reset();
      setCopied(false);
      await queryClient.invalidateQueries({ queryKey: ["api-keys"] });
    },
  });
  const form = useForm({
    defaultValues: { name: "" },
    onSubmit: ({ value }) => {
      if (value.name.trim() && !createMutation.isPending) createMutation.mutate(value.name);
    },
  });
  const name = useSelector(form.store, (state) => state.values.name);
  const revokeMutation = useMutation({
    mutationFn: (id: string) => removeApiKey({ data: { id } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["api-keys"] });
    },
  });

  async function copySecret() {
    if (!issuedKey) return;
    await navigator.clipboard.writeText(issuedKey.secret);
    setCopied(true);
  }

  return (
    <div className={styles.stack}>
      <Panel>
        <div className={styles.panelHeader}>
          <div>
            <h2 className={styles.title}>Create an MCP key</h2>
            <p className={styles.description}>
              Use this key as the MCP client&apos;s <code>Bearer</code> token. The secret is shown
              only once. The key belongs to your account and uses your catalog and household
              permissions.
            </p>
          </div>
        </div>
        <Form formApi={form} className={styles.form}>
          <form.Field name="name">
            {(field) => (
              <Field.Root>
                <Field.Label>Name</Field.Label>
                <Field.Control
                  aria-label="API key name"
                  placeholder="My MCP client"
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  required
                  disabled={!hydrated || createMutation.isPending}
                />
              </Field.Root>
            )}
          </form.Field>
          <Button type="submit" disabled={!hydrated || !name.trim() || createMutation.isPending}>
            {createMutation.isPending ? "Creating…" : "Create key"}
          </Button>
        </Form>
        {createMutation.isError && (
          <FormError>Could not create the API key. Please try again.</FormError>
        )}
      </Panel>

      {issuedKey && (
        <Panel variant="solid" className={styles.secretPanel}>
          <div>
            <h2 className={styles.title}>Your new key is ready</h2>
            <p className={styles.description}>
              Copy it now. Famplan will not show this secret again.
            </p>
          </div>
          <div className={styles.secretRow}>
            <code className={styles.secret}>{issuedKey.secret}</code>
            <Button type="button" onClick={copySecret} variant="secondary">
              {copied ? "Copied" : "Copy token"}
            </Button>
          </div>
          <p className={styles.hint}>
            Configure your MCP client with <code>Authorization: Bearer {issuedKey.secret}</code>.
          </p>
        </Panel>
      )}

      <Panel>
        <div className={styles.panelHeader}>
          <div>
            <h2 className={styles.title}>Active keys</h2>
            <p className={styles.description}>
              Revoke a key immediately if you no longer trust that client.
            </p>
          </div>
        </div>
        {keys.isPending && <p className={styles.empty}>Loading keys…</p>}
        {keys.isError && <FormError>Could not load API keys.</FormError>}
        {keys.data?.api_keys.length === 0 && <p className={styles.empty}>No API keys yet.</p>}
        {keys.data && keys.data.api_keys.length > 0 && (
          <ul className={styles.list}>
            {keys.data.api_keys.map((key) => (
              <li className={styles.keyRow} key={key.id}>
                <div>
                  <strong>{key.name}</strong>
                  <span className={styles.meta}>
                    Expires {new Date(key.expires_at).toLocaleDateString()}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="danger"
                  disabled={!hydrated || revokeMutation.isPending}
                  onClick={() => revokeMutation.mutate(key.id)}
                >
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
