import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Form } from "../../components/ui/form";
import { OptionField } from "../../components/ui/option-field";
import { Panel } from "../../components/ui/panel";
import { FormError, Kicker } from "../../components/ui/text";
import { useSession } from "../auth/use-session";
import {
  addProduct,
  archiveProductByID,
  deleteProductByID,
  editProduct as updateProduct,
  unarchiveProductByID,
} from "./server";
import { productsQueryOptions, unitsQueryOptions } from "./queries";
import type { Product } from "./service";
import styles from "./products.module.css";

type ProductFormValues = {
  name: string;
  defaultUnitCode: string;
};

export function ProductsPanel() {
  const queryClient = useQueryClient();
  const session = useSession();
  const householdID = session.household?.id;
  const [showArchived, setShowArchived] = useState(false);
  const [editingProductID, setEditingProductID] = useState<number | null>(null);

  const unitsQuery = useQuery(unitsQueryOptions);
  const productsQuery = useQuery(productsQueryOptions(showArchived, householdID));
  const productMutation = useMutation({
    mutationFn: (values: ProductFormValues) => {
      const input = { name: values.name, default_unit_code: values.defaultUnitCode || null };
      if (editingProductID === null) {
        return addProduct({ data: input });
      }
      return updateProduct({ data: { productID: editingProductID, ...input } });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      resetForm();
    },
  });

  const form = useForm({
    defaultValues: { name: "", defaultUnitCode: "" },
    onSubmit: ({ value }) => productMutation.mutateAsync(value),
  });
  const archiveMutation = useMutation({
    mutationFn: (productID: number) => archiveProductByID({ data: { productID } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
  });
  const unarchiveMutation = useMutation({
    mutationFn: (productID: number) => unarchiveProductByID({ data: { productID } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (productID: number) => deleteProductByID({ data: { productID } }),
    onSuccess: (_data, productID) => {
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      if (editingProductID === productID) resetForm();
    },
  });

  function resetForm() {
    setEditingProductID(null);
    form.reset();
  }

  function editProduct(item: Product) {
    setEditingProductID(item.id);
    form.reset({ name: item.name, defaultUnitCode: item.default_unit_code ?? "" });
  }

  const products = productsQuery.data?.products ?? [];
  const units = unitsQuery.data?.units ?? [];
  const error =
    productMutation.error ??
    archiveMutation.error ??
    unarchiveMutation.error ??
    deleteMutation.error;

  return (
    <Panel aria-labelledby="products-heading">
      <div className={styles.header}>
        <div>
          <Kicker>Household pantry</Kicker>
          <h2 className={styles.title} id="products-heading">
            Products
          </h2>
        </div>
        <Field.Root variant="inline">
          <Field.Control
            type="checkbox"
            checked={showArchived}
            onChange={(event) => setShowArchived((event.currentTarget as HTMLInputElement).checked)}
          />
          <Field.Label>Show archived</Field.Label>
        </Field.Root>
      </div>

      <Form formApi={form} className={styles.form}>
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
                options={units.map((unit) => ({
                  value: unit.code,
                  label: `${unit.name} (${unit.symbol})`,
                }))}
                value={field.state.value || null}
                onValueChange={(value) => field.handleChange(value ?? "")}
                onBlur={field.handleBlur}
                placeholder="No default"
              />
            </Field.Root>
          )}
        </form.Field>
        <div className={styles.formActions}>
          <Button type="submit" disabled={productMutation.isPending}>
            {productMutation.isPending
              ? "Saving…"
              : editingProductID === null
                ? "Add product"
                : "Save product"}
          </Button>
          {editingProductID !== null && (
            <Button variant="secondary" type="button" onClick={resetForm}>
              Cancel
            </Button>
          )}
        </div>
      </Form>

      {error instanceof Error && <FormError className={styles.error}>{error.message}</FormError>}

      {productsQuery.isLoading ? (
        <p className={styles.empty}>Loading products…</p>
      ) : products.length === 0 ? (
        <p className={styles.empty}>
          {showArchived ? "No products yet." : "No active products yet. Add the first one above."}
        </p>
      ) : (
        <ul className={styles.list}>
          {products.map((item) => (
            <li className={styles.row} key={item.id}>
              <div>
                <strong>{item.name}</strong>
                <span className={styles.rowMeta}>
                  {item.default_unit_code
                    ? (units.find((unit) => unit.code === item.default_unit_code)?.symbol ??
                      item.default_unit_code)
                    : "No default unit"}
                  {item.archived_at && <span className={styles.archivedBadge}>Archived</span>}
                </span>
              </div>
              <div className={styles.rowActions}>
                <Button
                  variant="secondary"
                  type="button"
                  aria-label={`Edit ${item.name}`}
                  onClick={() => editProduct(item)}
                >
                  Edit
                </Button>
                {item.archived_at ? (
                  <Button
                    variant="secondary"
                    type="button"
                    aria-label={`Unarchive ${item.name}`}
                    disabled={unarchiveMutation.isPending}
                    onClick={() => unarchiveMutation.mutate(item.id)}
                  >
                    Unarchive
                  </Button>
                ) : (
                  <Button
                    variant="danger"
                    type="button"
                    aria-label={`Archive ${item.name}`}
                    disabled={archiveMutation.isPending}
                    onClick={() => archiveMutation.mutate(item.id)}
                  >
                    Archive
                  </Button>
                )}
                <Button
                  variant="danger"
                  type="button"
                  aria-label={`Delete ${item.name}`}
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(item.id)}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
