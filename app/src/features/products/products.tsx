import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { OptionField } from "../../components/ui/option-field";
import {
  addProduct,
  archiveProductByID,
  editProduct as updateProduct,
  getProducts,
  getUnits,
} from "./server";
import type { Product } from "./service";

type ProductFormValues = {
  name: string;
  defaultUnitCode: string;
};

export function ProductsPanel() {
  const queryClient = useQueryClient();
  const [showArchived, setShowArchived] = useState(false);
  const [editingProductID, setEditingProductID] = useState<number | null>(null);

  const unitsQuery = useQuery({
    queryKey: ["units"],
    queryFn: () => getUnits(),
  });
  const productsQuery = useQuery({
    queryKey: ["products", showArchived],
    queryFn: () => getProducts({ data: { includeArchived: showArchived } }),
  });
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
  const error = productMutation.error ?? archiveMutation.error;

  return (
    <section className="products-panel" aria-labelledby="products-heading">
      <div className="products-panel__header">
        <div>
          <p className="card-kicker">Household pantry</p>
          <h2 id="products-heading">Products</h2>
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

      <form
        className="product-form"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
        noValidate
      >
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
        <div className="product-form__actions">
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
      </form>

      {error instanceof Error && (
        <p className="form-error product-error" role="alert">
          {error.message}
        </p>
      )}

      {productsQuery.isLoading ? (
        <p className="products-empty">Loading products…</p>
      ) : products.length === 0 ? (
        <p className="products-empty">
          {showArchived ? "No products yet." : "No active products yet. Add the first one above."}
        </p>
      ) : (
        <ul className="product-list">
          {products.map((item) => (
            <li className="product-row" key={item.id}>
              <div>
                <strong>{item.name}</strong>
                <span className="product-row__meta">
                  {item.default_unit_code
                    ? (units.find((unit) => unit.code === item.default_unit_code)?.symbol ??
                      item.default_unit_code)
                    : "No default unit"}
                  {item.archived_at && <span className="archived-badge">Archived</span>}
                </span>
              </div>
              <div className="product-row__actions">
                <Button
                  variant="secondary"
                  type="button"
                  aria-label={`Edit ${item.name}`}
                  onClick={() => editProduct(item)}
                >
                  Edit
                </Button>
                {!item.archived_at && (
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
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
