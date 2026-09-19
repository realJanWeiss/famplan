import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BottomSheet } from "../../components/ui/bottom-sheet";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { OptionField } from "../../components/ui/option-field";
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
  const householdID = useSession().household?.id;
  const [view, setView] = useState<"active" | "archived">("active");
  const [search, setSearch] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selected, setSelected] = useState<Product | null>(null);
  const [draft, setDraft] = useState<ProductDraft>(emptyDraft);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const unitsQuery = useQuery(unitsQueryOptions);
  const productsQuery = useQuery(productsQueryOptions(true, householdID));
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["products"] });
  const saveMutation = useMutation({
    mutationFn: () =>
      selected
        ? editProduct({
            data: {
              productID: selected.id,
              name: draft.name,
              default_unit_code: draft.defaultUnitCode || null,
            },
          })
        : addProduct({
            data: { name: draft.name, default_unit_code: draft.defaultUnitCode || null },
          }),
    onSuccess: async (product) => {
      await invalidate();
      setStatus(selected ? `${product.name} updated.` : `${product.name} added.`);
      closeSheet();
    },
  });
  const archiveMutation = useMutation({
    mutationFn: (product: Product) =>
      product.archived_at
        ? unarchiveProductByID({ data: { productID: product.id } })
        : archiveProductByID({ data: { productID: product.id } }),
    onSuccess: async (product) => {
      await invalidate();
      setStatus(product.archived_at ? `${product.name} archived.` : `${product.name} restored.`);
      closeSheet();
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (product: Product) => deleteProductByID({ data: { productID: product.id } }),
    onSuccess: async () => {
      await invalidate();
      setStatus("Product deleted.");
      closeSheet();
    },
  });

  const products = productsQuery.data?.products ?? [];
  const units = unitsQuery.data?.units ?? [];
  const needle = search.trim().toLowerCase();
  const visible = products.filter(
    (product) =>
      Boolean(product.archived_at) === (view === "archived") &&
      (!needle || product.name.toLowerCase().includes(needle)),
  );

  function openCreate() {
    setSelected(null);
    setDraft(emptyDraft());
    setConfirmDelete(false);
    resetMutations();
    setSheetOpen(true);
  }

  function openEdit(product: Product) {
    setSelected(product);
    setDraft({ name: product.name, defaultUnitCode: product.default_unit_code ?? "" });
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

  const error = saveMutation.error ?? archiveMutation.error ?? deleteMutation.error;

  return (
    <section className={styles.workspace} aria-labelledby="product-list-heading">
      <h2 className={styles.visuallyHidden} id="product-list-heading">
        Products
      </h2>
      <div className={styles.toolbar}>
        <label className={styles.search}>
          <span aria-hidden="true">⌕</span>
          <span className={styles.visuallyHidden}>Search products</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
            placeholder="Search products"
          />
        </label>
        <Button type="button" onClick={openCreate}>
          + Add product
        </Button>
      </div>
      <div className={styles.tabs} role="tablist" aria-label="Product status">
        <button
          type="button"
          role="tab"
          aria-selected={view === "active"}
          onClick={() => setView("active")}
        >
          Active
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "archived"}
          onClick={() => setView("archived")}
        >
          Archived
        </button>
      </div>
      {status && <output className={styles.status}>{status}</output>}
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
              : view === "archived"
                ? "No archived products."
                : "No active products yet."}
          </strong>
          {needle ? (
            <button type="button" className={styles.textButton} onClick={() => setSearch("")}>
              Clear search
            </button>
          ) : (
            view === "active" && (
              <Button type="button" onClick={openCreate}>
                Add the first product
              </Button>
            )
          )}
        </div>
      ) : (
        <ul className={styles.list}>
          {visible.map((product) => (
            <li key={product.id}>
              <button
                type="button"
                className={styles.productRow}
                onClick={() => openEdit(product)}
                aria-label={`Edit ${product.name}`}
              >
                <span>
                  <strong>{product.name}</strong>
                  <small>
                    {product.default_unit_code
                      ? `Default · ${units.find((unit) => unit.code === product.default_unit_code)?.name ?? product.default_unit_code}`
                      : "No default unit"}
                  </small>
                </span>
                <span className={styles.rowAction}>
                  {product.archived_at ? "Restore or edit" : "Edit"}{" "}
                  <span aria-hidden="true">›</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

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
              type="button"
              disabled={!draft.name.trim() || saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              {saveMutation.isPending ? "Saving…" : selected ? "Save product" : "Add product"}
            </Button>
          </>
        }
      >
        <div className={styles.form}>
          <Field.Root>
            <Field.Label>Product name</Field.Label>
            <Field.Control
              value={draft.name}
              onValueChange={(name) => setDraft((value) => ({ ...value, name }))}
              placeholder="e.g. Olive oil"
              required
            />
          </Field.Root>
          <Field.Root>
            <Field.Label>Default unit</Field.Label>
            <OptionField
              value={draft.defaultUnitCode || null}
              onValueChange={(defaultUnitCode) =>
                setDraft((value) => ({ ...value, defaultUnitCode: defaultUnitCode ?? "" }))
              }
              options={units.map((unit) => ({
                value: unit.code,
                label: `${unit.name} (${unit.symbol})`,
              }))}
              placeholder="No default"
            />
          </Field.Root>
          {error instanceof Error && (
            <p className={styles.error} role="alert">
              {error.message}
            </p>
          )}
        </div>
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
            {confirmDelete ? (
              <div className={styles.confirm}>
                <p>
                  Permanently delete {selected.name}? Products used by inventory, recipes, or
                  shopping cannot be deleted.
                </p>
                <Button type="button" variant="secondary" onClick={() => setConfirmDelete(false)}>
                  Keep product
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(selected)}
                >
                  {deleteMutation.isPending ? "Deleting…" : "Delete product"}
                </Button>
              </div>
            ) : (
              <button
                type="button"
                className={styles.dangerLink}
                onClick={() => setConfirmDelete(true)}
              >
                Delete product
              </button>
            )}
          </div>
        )}
      </BottomSheet>
    </section>
  );
}
