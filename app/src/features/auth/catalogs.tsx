import { collectionLabel } from "./collection-label";
import { useHydrated } from "../../lib/use-hydrated";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Form } from "../../components/ui/form";
import { OptionField } from "../../components/ui/option-field";
import { useAppForm } from "../../components/ui/use-app-form";
import { Panel } from "../../components/ui/panel";
import { FormError } from "../../components/ui/text";
import { meQueryOptions } from "./queries";
import {
  addCatalog,
  changeDefaultCollection,
  getSharing,
  linkCatalog,
  shareHouseholdCollection,
  getCatalogMembers,
  shareCatalog,
  unshareCatalog,
} from "./server";
import { useSession } from "./use-session";
import styles from "./catalogs.module.css";

type Permission = "viewer" | "editor";

const permissionOptions = [
  { value: "viewer", label: "Can view" },
  { value: "editor", label: "Can edit" },
];
const defaultShareValues: { householdName: string; role: Permission } = {
  householdName: "",
  role: "viewer",
};
const defaultIndividualValues: { username: string; role: Permission } = {
  username: "",
  role: "viewer",
};

export function SharingPanel() {
  const hydrated = useHydrated();
  const session = useSession();
  const queryClient = useQueryClient();
  const router = useRouter();
  const householdId = session.household!.id;
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [status, setStatus] = useState("");
  const sharing = useQuery({
    queryKey: ["sharing", householdId],
    queryFn: () => getSharing({ data: { householdId } }),
  });
  const collections = sharing.data?.collections ?? [];
  const owned = collections.filter((item) => item.role === "owner");
  const editable = collections.filter((item) => ["owner", "editor"].includes(item.role));
  const selected = owned.find((item) => item.id === selectedId) ?? owned[0];
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: meQueryOptions.queryKey }),
      queryClient.invalidateQueries({ queryKey: ["sharing"] }),
      queryClient.invalidateQueries({ queryKey: ["products"] }),
      queryClient.invalidateQueries({ queryKey: ["recipes"] }),
    ]);
    await router.invalidate();
  };
  const share = useMutation({
    mutationFn: (values: typeof defaultShareValues) =>
      shareHouseholdCollection({
        data: { householdId, catalogId: selected!.id, ...values },
      }),
    onSuccess: async (result) => {
      await refresh();
      shareForm.setFieldValue("householdName", "");
      setStatus(
        `${result.name} can now ${result.role === "editor" ? "edit" : "view"} these recipes and products.`,
      );
    },
  });
  const changeDefault = useMutation({
    mutationFn: (catalogId: number) =>
      changeDefaultCollection({ data: { householdId, catalogId } }),
    onSuccess: async () => {
      await refresh();
      setStatus("New recipes and products will be saved here.");
    },
  });
  const create = useMutation({
    mutationFn: async (values: { name: string }) => {
      const created = await addCatalog({ data: values });
      await linkCatalog({ data: { householdId, catalogId: created.id } });
      return created;
    },
    onSuccess: async (result) => {
      await refresh();
      createForm.reset();
      setSelectedId(result.id);
      setStatus("Separate collection added.");
    },
  });
  const shareForm = useAppForm({
    defaultValues: defaultShareValues,
    onSubmit: ({ value }) => {
      if (hydrated && selected && !share.isPending) share.mutate(value);
    },
  });
  const createForm = useAppForm({
    defaultValues: { name: "" },
    onSubmit: ({ value }) => {
      if (hydrated && !create.isPending) create.mutate(value);
    },
  });
  const error = sharing.error ?? share.error ?? changeDefault.error ?? create.error;
  const administrator = ["owner", "admin"].includes(session.membership?.role ?? "");
  return (
    <div className={styles.workspace}>
      <p>
        Your household sees all its recipes and products together. Sharing never includes stock,
        shopping lists, tasks, or meal plans.
      </p>
      {status && <output>{status}</output>}
      {error && <FormError>{error.message}</FormError>}
      {sharing.isPending && <p>Loading sharing settings…</p>}
      {selected && (
        <Panel className={styles.panel}>
          <h2>Share recipes and products</h2>
          {owned.length > 1 && (
            <Field.Root>
              <Field.Label>Collection to share</Field.Label>
              <OptionField
                options={owned.map((item) => ({
                  value: item.id,
                  label: collectionLabel(item.name),
                }))}
                value={selected.id}
                onValueChange={setSelectedId}
              />
            </Field.Root>
          )}
          <p>
            Enter the other household’s exact name. You can change their permission by sharing with
            the same household again.
          </p>
          <Form formApi={shareForm} className={styles.form}>
            <shareForm.AppField name="householdName">
              {(field) => (
                <field.Input
                  label="Household name"
                  required
                  maxLength={100}
                  disabled={!hydrated || share.isPending}
                />
              )}
            </shareForm.AppField>
            <shareForm.AppField name="role">
              {(field) => (
                <field.Select
                  label="Permission"
                  options={permissionOptions}
                  required
                  disabled={!hydrated || share.isPending}
                />
              )}
            </shareForm.AppField>
            <Button type="submit" disabled={!hydrated || share.isPending}>
              {share.isPending ? "Sharing…" : "Share with household"}
            </Button>
          </Form>
          <h3>Shared with</h3>
          <ul className={styles.list}>
            {sharing.data?.shared_households
              .filter((item) => item.catalog_id === selected.id)
              .map((item) => (
                <li key={item.household_id}>
                  <span>{item.name}</span>
                  <span>{item.role === "editor" ? "Can edit" : "Can view"}</span>
                </li>
              ))}
          </ul>
          {!sharing.data?.shared_households.some((item) => item.catalog_id === selected.id) && (
            <p>No other households yet.</p>
          )}
          <details>
            <summary>Individual permissions</summary>
            <IndividualAccess key={selected.id} catalogId={selected.id} onChange={refresh} />
          </details>
        </Panel>
      )}
      {collections.some((item) => item.role !== "owner") && (
        <Panel className={styles.panel}>
          <h2>Shared with your household</h2>
          <ul className={styles.list}>
            {collections
              .filter((item) => item.role !== "owner")
              .map((item) => (
                <li key={item.id}>
                  <span>{collectionLabel(item.name)}</span>
                  <span>{item.role === "editor" ? "Can edit" : "Can view"}</span>
                </li>
              ))}
          </ul>
          <p>
            These products and recipes already appear in your lists. Ask their owner to change your
            permission.
          </p>
        </Panel>
      )}
      {administrator && editable.length > 1 && (
        <Panel className={styles.panel}>
          <h2>Where new items are saved</h2>
          <p>
            All collections appear together. This only chooses where new recipes and products are
            created.
          </p>
          <Field.Root>
            <Field.Label>Save new items to</Field.Label>
            <OptionField
              options={editable.map((item) => ({
                value: item.id,
                label: collectionLabel(item.name),
              }))}
              value={session.catalog?.id ?? null}
              disabled={changeDefault.isPending || !hydrated}
              onValueChange={(value) => {
                if (value !== null) changeDefault.mutate(value);
              }}
            />
          </Field.Root>
        </Panel>
      )}
      {administrator && (
        <details>
          <summary>Advanced collection settings</summary>
          <Panel className={styles.panel}>
            <h2>Add a separate collection</h2>
            <p>
              Only needed when you want to keep some recipes and products separate for sharing. They
              will still appear together in your household.
            </p>
            <Form formApi={createForm} className={styles.form}>
              <createForm.AppField name="name">
                {(field) => (
                  <field.Input
                    label="Collection name"
                    required
                    maxLength={100}
                    disabled={!hydrated || create.isPending}
                  />
                )}
              </createForm.AppField>
              <Button type="submit" disabled={!hydrated || create.isPending}>
                Add collection
              </Button>
            </Form>
          </Panel>
        </details>
      )}
    </div>
  );
}

function IndividualAccess({
  catalogId,
  onChange,
}: {
  catalogId: number;
  onChange: () => Promise<void>;
}) {
  const hydrated = useHydrated();
  const queryClient = useQueryClient();
  const members = useQuery({
    queryKey: ["catalog-members", catalogId],
    queryFn: () => getCatalogMembers({ data: { catalogId } }),
  });
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["catalog-members", catalogId] });
    await onChange();
  };
  const share = useMutation({
    mutationFn: (values: typeof defaultIndividualValues) =>
      shareCatalog({ data: { catalogId, ...values } }),
    onSuccess: async () => {
      await refresh();
      form.setFieldValue("username", "");
    },
  });
  const form = useAppForm({
    defaultValues: defaultIndividualValues,
    onSubmit: ({ value }) => {
      if (hydrated && !share.isPending) share.mutate(value);
    },
  });
  const remove = useMutation({
    mutationFn: (userId: string) => unshareCatalog({ data: { catalogId, userId } }),
    onSuccess: refresh,
  });
  const error = members.error ?? share.error ?? remove.error;
  return (
    <div className={styles.panel}>
      <p>
        Individual permissions apply across households. Removing them leaves any access granted
        through a household in place.
      </p>
      {error && <FormError>{error.message}</FormError>}
      <ul className={styles.list}>
        {members.data?.members.map((member) => (
          <li key={member.user_id}>
            <span>
              {member.display_name} ({member.username}) ·{" "}
              {member.role === "owner"
                ? "Owner"
                : member.role === "editor"
                  ? "Can edit"
                  : "Can view"}
            </span>
            {member.role !== "owner" && (
              <Button
                variant="secondary"
                disabled={remove.isPending}
                onClick={() => remove.mutate(member.user_id)}
              >
                Remove individual permission
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Form formApi={form} className={styles.form}>
        <form.AppField name="username">
          {(field) => (
            <field.Input
              label="Account username"
              required
              maxLength={30}
              disabled={!hydrated || share.isPending}
            />
          )}
        </form.AppField>
        <form.AppField name="role">
          {(field) => (
            <field.Select
              label="Individual permission"
              options={permissionOptions}
              required
              disabled={!hydrated || share.isPending}
            />
          )}
        </form.AppField>
        <Button type="submit" disabled={!hydrated || share.isPending}>
          Update individual permission
        </Button>
      </Form>
    </div>
  );
}
