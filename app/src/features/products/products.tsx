import { collectionLabel } from "../auth/collection-label";
import { useForm, useSelector } from "@tanstack/react-form";
import { Form } from "../../components/ui/form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BottomSheet } from "../../components/ui/bottom-sheet";
import { Button } from "../../components/ui/button";
import createActionStyles from "../../components/ui/list-create-action.module.css";
import { ConfirmationDialog } from "../../components/ui/confirmation-dialog";
import { Field } from "../../components/ui/field";
import { OptionField } from "../../components/ui/option-field";
import { Tabs } from "../../components/ui/tabs";
import { useSession } from "../auth/use-session";
import { productsQueryOptions, unitsQueryOptions } from "./queries";
import {
  addProduct,
  archiveProductByID,
  deleteProductByID,
  editProduct,
  unarchiveProductByID,
} from "./server";
import type { Product } from "./service";
import styles from "./products.module.css";

type ProductDraft = { name: string; defaultUnitCode: string };
const emptyDraft = (): ProductDraft => ({ name: "", defaultUnitCode: "" });

export function ProductsPanel() {
  const queryClient = useQueryClient();
  const session = useSession();
  const householdID = session.household?.id;
  const canCreate = session.catalog !== null && session.catalog !== undefined;
  const canEdit = (product: Product) =>
    ["owner", "editor"].includes(
      session.catalogs.find((item) => item.id === product.catalog_id)?.role ?? "",
    );
  const [view, setView] = useState<"active" | "archived">("active");
  const [search, setSearch] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selected, setSelected] = useState<Product | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const unitsQuery = useQuery(unitsQueryOptions);
  const productsQuery = useQuery(productsQueryOptions(true, householdID));
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["products"] });
  const saveMutation = useMutation({
    mutationFn: (draft: ProductDraft) =>
      selected
        ? editProduct({
            data: {
              productID: selected.id,
              householdId: householdID,
              name: draft.name,
              default_unit_code: draft.defaultUnitCode || null,
            },
          })
        : addProduct({
            data: {
              householdId: householdID,
              name: draft.name,
              default_unit_code: draft.defaultUnitCode || null,
            },
          }),
    onSuccess: async (product) => {
      await invalidate();
      setStatus(selected ? `${product.name} updated.` : `${product.name} added.`);
      closeSheet();
    },
  });
  const form = useForm({
    defaultValues: emptyDraft(),
    onSubmit: ({ value }) => {
      if (value.name.trim() && !saveMutation.isPending) saveMutation.mutate(value);
    },
  });
  const name = useSelector(form.store, (state) => state.values.name);
  const archiveMutation = useMutation({
    mutationFn: (product: Product) =>
      product.archived_at
        ? unarchiveProductByID({ data: { productID: product.id, householdId: householdID } })
        : archiveProductByID({ data: { productID: product.id, householdId: householdID } }),
    onSuccess: async (product) => {
      await invalidate();
      setStatus(product.archived_at ? `${product.name} archived.` : `${product.name} restored.`);
      closeSheet();
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (product: Product) =>
      deleteProductByID({ data: { productID: product.id, householdId: householdID } }),
    onSuccess: async () => {
      await invalidate();
      setStatus("Product deleted.");
      closeSheet();
    },
  });

  const products = productsQuery.data?.products ?? [];
  const units = unitsQuery.data?.units ?? [];
  const needle = search.trim().toLowerCase();
  const matchingProducts = products.filter(
    (product) => !needle || product.name.toLowerCase().includes(needle),
  );

  function openCreate() {
    setSelected(null);
    form.reset(emptyDraft(), { keepDefaultValues: true });
    setConfirmDelete(false);
    resetMutations();
    setSheetOpen(true);
  }

  function openEdit(product: Product) {
    setSelected(product);
    form.reset(
      { name: product.name, defaultUnitCode: product.default_unit_code ?? "" },
      { keepDefaultValues: true },
    );
    setConfirmDelete(false);
    resetMutations();
    setSheetOpen(true);
  }

  function closeSheet() {
    setSheetOpen(false);
    setConfirmDelete(false);
    resetMutations();
  }

  function resetMutations() {
    saveMutation.reset();
    archiveMutation.reset();
    deleteMutation.reset();
  }

  const error = saveMutation.error ?? archiveMutation.error;

  return (
    <Tabs.Root
      render={<section />}
      className={`${styles.workspace} ${createActionStyles.withAction}`}
      aria-labelledby="product-list-heading"
      value={view}
      onValueChange={setView}
    >
      <h2 className={styles.visuallyHidden} id="product-list-heading">
        Products
      </h2>
      <div className={createActionStyles.row}>
        <Button
          className={createActionStyles.action}
          type="button"
          disabled={!canCreate}
          onClick={openCreate}
        >
          + Add product
        </Button>
      </div>
      <label className={styles.search}>
        <span aria-hidden="true">⌕</span>
        <span className={styles.visuallyHidden}>Search products</span>
        <input
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          placeholder="Search products"
        />
      </label>
      <Tabs.List className={styles.statusTabs} aria-label="Product status" activateOnFocus>
        <Tabs.Tab value="active">Active</Tabs.Tab>
        <Tabs.Tab value="archived">Archived</Tabs.Tab>
      </Tabs.List>
      {status && <output className={styles.status}>{status}</output>}
      {(["active", "archived"] as const).map((tab) => {
        const visible = matchingProducts.filter(
          (product) => Boolean(product.archived_at) === (tab === "archived"),
        );
        return (
          <Tabs.Panel key={tab} value={tab}>
            {productsQuery.isError ? (
              <div className={styles.empty} role="alert">
                <strong>Couldn’t load products.</strong>
                <Button type="button" variant="secondary" onClick={() => productsQuery.refetch()}>
                  Try again
                </Button>
              </div>
            ) : productsQuery.isLoading ? (
              <p className={styles.empty}>Loading products…</p>
            ) : visible.length === 0 ? (
              <div className={styles.empty}>
                <strong>
                  {needle
                    ? "No matching products."
                    : tab === "archived"
                      ? "No archived products."
                      : "No active products yet."}
                </strong>
                {needle && (
                  <button type="button" className={styles.textButton} onClick={() => setSearch("")}>
                    Clear search
                  </button>
                )}
              </div>
            ) : (
              <ul className={styles.list}>
                {visible.map((product) => (
                  <li key={product.id}>
                    <button
                      type="button"
                      className={styles.productRow}
                      disabled={!canEdit(product)}
                      onClick={() => openEdit(product)}
                      aria-label={`Edit ${product.name}`}
                    >
                      <span>
                        <strong>{product.name}</strong>
                        {session.catalogs.find((item) => item.id === product.catalog_id)?.role !==
                          "owner" && (
                          <small>
                            Shared by{" "}
                            {collectionLabel(
                              session.catalogs.find((item) => item.id === product.catalog_id)
                                ?.name ?? "another household",
                            )}
                          </small>
                        )}
                        <small>
                          {product.default_unit_code
                            ? `Default · ${units.find((unit) => unit.code === product.default_unit_code)?.name ?? product.default_unit_code}`
                            : "No default unit"}
                        </small>
                      </span>
                      <span className={styles.rowAction}>
                        {canEdit(product)
                          ? product.archived_at
                            ? "Restore or edit"
                            : "Edit"
                          : "Can view"}{" "}
                        <span aria-hidden="true">›</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Tabs.Panel>
        );
      })}

      <BottomSheet
        open={sheetOpen}
        onOpenChange={(open) => !open && closeSheet()}
        title={selected ? selected.name : "Add product"}
        description="The default unit only prefills new entries. Existing quantities keep their own units."
        footer={
          <>
            <Button type="button" variant="secondary" onClick={closeSheet}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="product-editor"
              disabled={!name.trim() || saveMutation.isPending}
            >
              {saveMutation.isPending ? "Saving…" : selected ? "Save product" : "Add product"}
            </Button>
          </>
        }
      >
        <Form id="product-editor" formApi={form} className={styles.form}>
          <form.Field name="name">
            {(field) => (
              <Field.Root>
                <Field.Label>Product name</Field.Label>
                <Field.Control
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  placeholder="e.g. Olive oil"
                  required
                />
              </Field.Root>
            )}
          </form.Field>
          <form.Field name="defaultUnitCode">
            {(field) => (
              <Field.Root>
                <Field.Label>Default unit</Field.Label>
                <OptionField
                  value={field.state.value || null}
                  onValueChange={(value) => field.handleChange(value ?? "")}
                  onBlur={field.handleBlur}
                  options={units.map((unit) => ({
                    value: unit.code,
                    label: `${unit.name} (${unit.symbol})`,
                  }))}
                  placeholder="No default"
                />
              </Field.Root>
            )}
          </form.Field>
          {error instanceof Error && (
            <p className={styles.error} role="alert">
              {error.message}
            </p>
          )}
        </Form>
        {selected && (
          <div className={styles.maintenance}>
            <Button
              type="button"
              variant="secondary"
              disabled={archiveMutation.isPending}
              onClick={() => archiveMutation.mutate(selected)}
            >
              {archiveMutation.isPending
                ? "Updating…"
                : selected.archived_at
                  ? "Restore product"
                  : "Archive product"}
            </Button>
            <button
              type="button"
              className={styles.dangerLink}
              onClick={() => {
                deleteMutation.reset();
                setConfirmDelete(true);
              }}
            >
              Delete product
            </button>
            <ConfirmationDialog
              open={confirmDelete}
              onOpenChange={setConfirmDelete}
              title={`Delete ${selected.name}?`}
              description="This permanently deletes the product. Products used by inventory, recipes, or shopping cannot be deleted."
              confirmLabel="Delete product"
              cancelLabel="Keep product"
              pendingLabel="Deleting…"
              pending={deleteMutation.isPending}
              error={deleteMutation.error?.message}
              onConfirm={() => deleteMutation.mutate(selected)}
            />
          </div>
        )}
      </BottomSheet>
    </Tabs.Root>
  );
}
