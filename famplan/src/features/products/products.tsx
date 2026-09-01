import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import {
  archiveProduct,
  createProduct,
  listProducts,
  listUnits,
  updateProduct,
  type Product,
} from "../../api/client";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";

type ProductsPanelProps = {
  token: string;
};

export function ProductsPanel({ token }: ProductsPanelProps) {
  const queryClient = useQueryClient();
  const [showArchived, setShowArchived] = useState(false);
  const [editingProductID, setEditingProductID] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [defaultUnitCode, setDefaultUnitCode] = useState("");

  const unitsQuery = useQuery({
    queryKey: ["units", token],
    queryFn: () => listUnits(token),
  });
  const productsQuery = useQuery({
    queryKey: ["products", token, showArchived],
    queryFn: () => listProducts(token, showArchived),
  });
  const productMutation = useMutation({
    mutationFn: () => {
      const input = { name, default_unit_code: defaultUnitCode || null };
      if (editingProductID === null) {
        return createProduct(token, input);
      }
      return updateProduct(token, editingProductID, input);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["products", token] });
      resetForm();
    },
  });
  const archiveMutation = useMutation({
    mutationFn: (productID: number) => archiveProduct(token, productID),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["products", token] });
    },
  });

  function resetForm() {
    setEditingProductID(null);
    setName("");
    setDefaultUnitCode("");
  }

  function editProduct(item: Product) {
    setEditingProductID(item.id);
    setName(item.name);
    setDefaultUnitCode(item.default_unit_code ?? "");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    productMutation.mutate();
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

      <form className="product-form" onSubmit={submit} noValidate>
        <Field.Root>
          <Field.Label>Product name</Field.Label>
          <Field.Control
            value={name}
            onValueChange={setName}
            placeholder="e.g. Olive oil"
            required
          />
        </Field.Root>
        <Field.Root>
          <Field.Label>Default unit</Field.Label>
          <Field.Control
            render={
              <select>
                <option value="">No default</option>
                {units.map((unit) => (
                  <option key={unit.code} value={unit.code}>
                    {unit.name} ({unit.symbol})
                  </option>
                ))}
              </select>
            }
            value={defaultUnitCode}
            onValueChange={setDefaultUnitCode}
          />
        </Field.Root>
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
