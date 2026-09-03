import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Form } from "../../components/ui/form";
import { OptionField } from "../../components/ui/option-field";
import { Panel } from "../../components/ui/panel";
import { SectionHeading } from "../../components/ui/section-heading";
import { FormError } from "../../components/ui/text";
import { useSession } from "../auth/use-session";
import { productsQueryOptions, unitsQueryOptions } from "../products/queries";
import { inventoryQueryOptions } from "./queries";
import { addInventoryItem, editInventoryItem, removeInventoryItem } from "./server";
import type { InventoryInput, InventoryItem } from "./service";
import styles from "./inventory.module.css";

type InventoryFormValues = {
  productID: string;
  quantityValue: string;
  unitCode: string;
  expirationDate: string;
  note: string;
  sourceShoppingItemID: string;
};

function emptyInventoryForm(): InventoryFormValues {
  return {
    productID: "",
    quantityValue: "1",
    unitCode: "",
    expirationDate: "",
    note: "",
    sourceShoppingItemID: "",
  };
}

function inventoryFormValues(item: InventoryItem): InventoryFormValues {
  return {
    productID: String(item.product_id),
    quantityValue: String(item.quantity_value),
    unitCode: item.unit_code,
    expirationDate: item.expiration_date ?? "",
    note: item.note ?? "",
    sourceShoppingItemID: item.source_shopping_item_id ? String(item.source_shopping_item_id) : "",
  };
}

function inventoryInput(values: InventoryFormValues): InventoryInput {
  return {
    product_id: Number(values.productID),
    quantity_value: Number(values.quantityValue),
    unit_code: values.unitCode,
    expiration_date: values.expirationDate || null,
    note: values.note.trim() || null,
    source_shopping_item_id: values.sourceShoppingItemID
      ? Number(values.sourceShoppingItemID)
      : null,
  };
}

function formatExpirationDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function InventoryPanel() {
  const queryClient = useQueryClient();
  const session = useSession();
  const householdID = session.household?.id;
  const [editingInventoryItemID, setEditingInventoryItemID] = useState<number | null>(null);
  const inventoryQuery = useQuery(inventoryQueryOptions(householdID));
  const productsQuery = useQuery(productsQueryOptions(true, householdID));
  const unitsQuery = useQuery(unitsQueryOptions);
  const saveMutation = useMutation({
    mutationFn: (values: InventoryFormValues) =>
      editingInventoryItemID === null
        ? addInventoryItem({ data: inventoryInput(values) })
        : editInventoryItem({
            data: { inventoryItemID: editingInventoryItemID, ...inventoryInput(values) },
          }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["inventory"] });
      resetForm();
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (inventoryItemID: number) => removeInventoryItem({ data: { inventoryItemID } }),
    onSuccess: (_data, deletedInventoryItemID) => {
      void queryClient.invalidateQueries({ queryKey: ["inventory"] });
      if (editingInventoryItemID === deletedInventoryItemID) resetForm();
    },
  });
  const form = useForm({
    defaultValues: emptyInventoryForm(),
    onSubmit: ({ value }) => saveMutation.mutateAsync(value),
  });

  function resetForm() {
    setEditingInventoryItemID(null);
    form.reset(emptyInventoryForm());
  }

  function editItem(item: InventoryItem) {
    setEditingInventoryItemID(item.id);
    const values = inventoryFormValues(item);
    form.setFieldValue("productID", values.productID);
    form.setFieldValue("quantityValue", values.quantityValue);
    form.setFieldValue("unitCode", values.unitCode);
    form.setFieldValue("expirationDate", values.expirationDate);
    form.setFieldValue("note", values.note);
    form.setFieldValue("sourceShoppingItemID", values.sourceShoppingItemID);
  }

  const items = inventoryQuery.data?.items ?? [];
  const products = productsQuery.data?.products ?? [];
  const units = unitsQuery.data?.units ?? [];
  const error = saveMutation.error ?? deleteMutation.error;
  const canEdit = products.length > 0 && units.length > 0;

  return (
    <div className={styles.workspace}>
      <Panel variant="solid" aria-labelledby="inventory-editor-heading">
        <SectionHeading
          eyebrow="Keep an eye on the pantry"
          title={editingInventoryItemID === null ? "Add inventory" : "Edit inventory"}
          titleId="inventory-editor-heading"
          aside="Track each amount separately."
        />

        <Form formApi={form} className={styles.form}>
          <form.Field name="productID">
            {(field) => (
              <Field.Root>
                <Field.Label>Product</Field.Label>
                <OptionField
                  options={products.map((product) => ({
                    value: String(product.id),
                    label: product.archived_at ? `${product.name} (archived)` : product.name,
                  }))}
                  value={field.state.value}
                  onValueChange={(value) => {
                    field.handleChange(value ?? "");
                    const product = products.find((item) => String(item.id) === value);
                    if (product?.default_unit_code) {
                      form.setFieldValue("unitCode", product.default_unit_code);
                    }
                  }}
                  onBlur={field.handleBlur}
                  aria-label="Product"
                  placeholder={products.length ? "Choose a product" : "Add a product first"}
                  searchPlaceholder="Search products…"
                  emptyMessage="No products found."
                  searchable
                  disabled={!canEdit}
                  required
                />
              </Field.Root>
            )}
          </form.Field>
          <form.Field name="quantityValue">
            {(field) => (
              <Field.Root>
                <Field.Label>Quantity</Field.Label>
                <Field.Control
                  type="number"
                  min="0"
                  step="any"
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  required
                />
              </Field.Root>
            )}
          </form.Field>
          <form.Field name="unitCode">
            {(field) => (
              <Field.Root>
                <Field.Label>Unit</Field.Label>
                <OptionField
                  options={units.map((unit) => ({
                    value: unit.code,
                    label: `${unit.name} (${unit.symbol})`,
                  }))}
                  value={field.state.value || null}
                  onValueChange={(value) => field.handleChange(value ?? "")}
                  onBlur={field.handleBlur}
                  placeholder={units.length ? "Choose a unit" : "Loading units…"}
                  disabled={!canEdit}
                  required
                />
              </Field.Root>
            )}
          </form.Field>
          <form.Field name="expirationDate">
            {(field) => (
              <Field.Root>
                <Field.Label>Expiration date</Field.Label>
                <Field.Control
                  type="date"
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                />
              </Field.Root>
            )}
          </form.Field>
          <form.Field name="note">
            {(field) => (
              <Field.Root className={styles.noteField}>
                <Field.Label>Note</Field.Label>
                <Field.Control
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  placeholder="e.g. opened in the fridge"
                />
              </Field.Root>
            )}
          </form.Field>
          {error instanceof Error && (
            <FormError className={styles.error}>{error.message}</FormError>
          )}
          <div className={styles.formActions}>
            <Button type="submit" disabled={saveMutation.isPending || !canEdit}>
              {saveMutation.isPending
                ? "Saving…"
                : editingInventoryItemID === null
                  ? "Add inventory"
                  : "Save changes"}
            </Button>
            {editingInventoryItemID !== null && (
              <Button type="button" variant="secondary" onClick={resetForm}>
                Cancel
              </Button>
            )}
          </div>
        </Form>
      </Panel>

      <Panel variant="solid" aria-labelledby="inventory-list-heading">
        <SectionHeading
          eyebrow="Shared with your household"
          title="What is at home"
          titleId="inventory-list-heading"
          aside={`${items.length} ${items.length === 1 ? "item" : "items"}`}
        />
        {inventoryQuery.isError ? (
          <p className={styles.empty} role="alert">
            Could not load inventory. Please try again.
          </p>
        ) : inventoryQuery.isLoading ? (
          <p className={styles.empty}>Loading inventory…</p>
        ) : items.length === 0 ? (
          <p className={styles.empty}>No inventory yet. Add the first item above.</p>
        ) : (
          <ul className={styles.list}>
            {items.map((item) => (
              <li className={styles.row} key={item.id}>
                <div>
                  <strong>{item.product_name}</strong>
                  <span className={styles.rowMeta}>
                    <span>
                      {item.quantity_value} {item.unit_symbol}
                    </span>
                    {item.expiration_date && (
                      <span className={styles.expiring}>
                        Use by {formatExpirationDate(item.expiration_date)}
                      </span>
                    )}
                    {item.note && <span className={styles.rowNote}>{item.note}</span>}
                  </span>
                </div>
                <div className={styles.rowActions}>
                  <Button
                    variant="secondary"
                    type="button"
                    aria-label={`Edit ${item.product_name}`}
                    onClick={() => editItem(item)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    type="button"
                    aria-label={`Remove ${item.product_name}`}
                    disabled={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(item.id)}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
