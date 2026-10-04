import fieldStyles from "../../components/ui/field.module.css";
import { collectionLabel } from "./collection-label";
import { useHydrated } from "../../lib/use-hydrated";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "../../components/ui/button";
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

export function SharingPanel() {
  const hydrated = useHydrated();
  const session = useSession();
  const queryClient = useQueryClient();
  const router = useRouter();
  const householdId = session.household!.id;
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [targetName, setTargetName] = useState("");
  const [role, setRole] = useState<"viewer" | "editor">("viewer");
  const [newName, setNewName] = useState("");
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
    mutationFn: () =>
      shareHouseholdCollection({
        data: { householdId, catalogId: selected!.id, householdName: targetName, role },
      }),
    onSuccess: async (result) => {
      await refresh();
      setTargetName("");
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
    mutationFn: async () => {
      const created = await addCatalog({ data: { name: newName } });
      await linkCatalog({ data: { householdId, catalogId: created.id } });
      return created;
    },
    onSuccess: async (result) => {
      await refresh();
      setNewName("");
      setSelectedId(result.id);
      setStatus("Separate collection added.");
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
            <label className={fieldStyles.field}>
              Collection to share
              <select
                className={fieldStyles.control}
                value={selected.id}
                onChange={(event) => setSelectedId(Number(event.target.value))}
              >
                {owned.map((item) => (
                  <option key={item.id} value={item.id}>
                    {collectionLabel(item.name)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p>
            Enter the other household’s exact name. You can change their permission by sharing with
            the same household again.
          </p>
          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              share.mutate();
            }}
          >
            <label className={fieldStyles.field}>
              Household name
              <input
                className={fieldStyles.control}
                value={targetName}
                onChange={(event) => setTargetName(event.target.value)}
                required
                maxLength={100}
                disabled={!hydrated}
              />
            </label>
            <label className={fieldStyles.field}>
              Permission
              <select
                className={fieldStyles.control}
                value={role}
                onChange={(event) => setRole(event.target.value as "viewer" | "editor")}
              >
                <option value="viewer">Can view</option>
                <option value="editor">Can edit</option>
              </select>
            </label>
            <Button type="submit" disabled={!hydrated || share.isPending}>
              {share.isPending ? "Sharing…" : "Share with household"}
            </Button>
          </form>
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
          <label className={fieldStyles.field}>
            Save new items to
            <select
              className={fieldStyles.control}
              value={session.catalog?.id ?? ""}
              disabled={changeDefault.isPending || !hydrated}
              onChange={(event) => changeDefault.mutate(Number(event.target.value))}
            >
              {editable.map((item) => (
                <option key={item.id} value={item.id}>
                  {collectionLabel(item.name)}
                </option>
              ))}
            </select>
          </label>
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
            <form
              className={styles.form}
              onSubmit={(event) => {
                event.preventDefault();
                create.mutate();
              }}
            >
              <label className={fieldStyles.field}>
                Collection name
                <input
                  className={fieldStyles.control}
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  required
                  maxLength={100}
                  disabled={!hydrated}
                />
              </label>
              <Button type="submit" disabled={!hydrated || create.isPending}>
                Add collection
              </Button>
            </form>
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
  const queryClient = useQueryClient();
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<"viewer" | "editor">("viewer");
  const members = useQuery({
    queryKey: ["catalog-members", catalogId],
    queryFn: () => getCatalogMembers({ data: { catalogId } }),
  });
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["catalog-members", catalogId] });
    await onChange();
  };
  const share = useMutation({
    mutationFn: () => shareCatalog({ data: { catalogId, username, role } }),
    onSuccess: async () => {
      await refresh();
      setUsername("");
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
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          share.mutate();
        }}
      >
        <label className={fieldStyles.field}>
          Account username
          <input
            className={fieldStyles.control}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            required
            maxLength={30}
          />
        </label>
        <label className={fieldStyles.field}>
          Individual permission
          <select
            className={fieldStyles.control}
            value={role}
            onChange={(event) => setRole(event.target.value as "viewer" | "editor")}
          >
            <option value="viewer">Can view</option>
            <option value="editor">Can edit</option>
          </select>
        </label>
        <Button type="submit" disabled={share.isPending}>
          Update individual permission
        </Button>
      </form>
    </div>
  );
}
