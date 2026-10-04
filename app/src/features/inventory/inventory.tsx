import { useForm, useSelector } from "@tanstack/react-form";
import { Form } from "../../components/ui/form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { BottomSheet } from "../../components/ui/bottom-sheet";
import { Button } from "../../components/ui/button";
import createActionStyles from "../../components/ui/list-create-action.module.css";
import { ConfirmationDialog } from "../../components/ui/confirmation-dialog";
import { Field } from "../../components/ui/field";
import { NumberField } from "../../components/ui/number-field";
import { OptionField } from "../../components/ui/option-field";
import { addDays, formatDay, householdToday } from "../../lib/dates";
import { useSession } from "../auth/use-session";
import { convertQuantity, roundQuantity } from "../products/quantity";
import { displayUnit, formatAmount } from "../products/format-unit";
import { productsQueryOptions, unitsQueryOptions } from "../products/queries";
import { addProduct } from "../products/server";
import { inventoryQueryOptions } from "./queries";
import {
  addInventoryItem,
  buyInventoryAgain,
  editInventoryItem,
  removeInventoryItem,
} from "./server";
import type { InventoryInput } from "./schema";
import type { InventoryItem } from "./service";
import styles from "./inventory.module.css";

type Sheet = "amount" | "details" | "add" | null;
type StockFilter = "all" | "in-stock" | "used-up";
type ExpiryFilter = "all" | "soon" | "undated";
type ItemDraft = {
  productID: string;
  quantityValue: string;
  unitCode: string;
  expirationDate: string;
  note: string;
};

const emptyDraft = (): ItemDraft => ({
  productID: "",
  quantityValue: "1",
  unitCode: "",
  expirationDate: "",
  note: "",
});

function useInventoryForm(initialValues: ItemDraft, onSubmit: (values: ItemDraft) => void) {
  return useForm({ defaultValues: initialValues, onSubmit: ({ value }) => onSubmit(value) });
}

function draftFromItem(item: InventoryItem): ItemDraft {
  return {
    productID: String(item.product_id),
    quantityValue: String(item.quantity_value),
    unitCode: item.unit_code,
    expirationDate: item.expiration_date ?? "",
    note: item.note ?? "",
  };
}

function draftInput(draft: ItemDraft): InventoryInput {
  return {
    product_id: Number(draft.productID),
    quantity_value: Number(draft.quantityValue),
    unit_code: draft.unitCode,
    expiration_date: draft.expirationDate || null,
    note: draft.note.trim() || null,
  };
}

function readableError(error: unknown) {
  return error instanceof Error ? error.message : null;
}

function normalizedProductName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function InventoryPanel({ initialItemID }: { initialItemID?: number } = {}) {
  const session = useSession();
  const householdID = session.household?.id;
  const inventoryQuery = useQuery(inventoryQueryOptions(householdID));
  if (inventoryQuery.isError) {
    return (
      <section className={styles.workspace} aria-labelledby="inventory-list-heading">
        <h2 className={styles.visuallyHidden} id="inventory-list-heading">
          Inventory entries
        </h2>
        <div className={styles.empty} role="alert">
          <strong>Couldn’t load what’s at home.</strong>
          <Button type="button" variant="secondary" onClick={() => inventoryQuery.refetch()}>
            Try again
          </Button>
        </div>
      </section>
    );
  }
  if (inventoryQuery.isLoading || !inventoryQuery.data) {
    return <p className={styles.empty}>Loading what’s at home…</p>;
  }
  return (
    <InventoryWorkspace
      key={`${householdID ?? "none"}:${initialItemID ?? "none"}`}
      initialItemID={initialItemID}
      items={inventoryQuery.data.items}
      householdID={householdID}
      timezone={session.household?.timezone ?? "UTC"}
    />
  );
}

function InventoryWorkspace({
  initialItemID,
  items,
  householdID,
  timezone,
}: {
  initialItemID?: number;
  items: InventoryItem[];
  householdID: number | undefined;
  timezone: string;
}) {
  const initialItem = items.find((item) => item.id === initialItemID) ?? null;
  const queryClient = useQueryClient();
  const productsQuery = useQuery(productsQueryOptions(true, householdID));
  const unitsQuery = useQuery(unitsQueryOptions);
  const [sheet, setSheet] = useState<Sheet>(initialItem ? "details" : null);
  const [selected, setSelected] = useState<InventoryItem | null>(initialItem);
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [expiryFilter, setExpiryFilter] = useState<ExpiryFilter>("all");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [dimensionChanged, setDimensionChanged] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [lastAmounts, setLastAmounts] = useState<
    Record<number, { quantity: number; unit: string }>
  >({});

  const invalidateInventory = () => queryClient.invalidateQueries({ queryKey: ["inventory"] });
  const saveMutation = useMutation({
    mutationFn: async ({ values, item }: { values: ItemDraft; item: InventoryItem | null }) => {
      const input = draftInput(values);
      return item
        ? editInventoryItem({
            data: { inventoryItemID: item.id, ...input, expected_revision: item.revision },
          })
        : addInventoryItem({ data: input });
    },
    onSuccess: async (saved, variables) => {
      if (variables.item && Number(variables.values.quantityValue) === 0) {
        setLastAmounts((values) => ({
          ...values,
          [variables.item!.id]: {
            quantity: variables.item!.quantity_value || 1,
            unit: variables.item!.unit_code,
          },
        }));
      }
      await invalidateInventory();
      setSelected(saved);
      setStatus(variables.item ? "Inventory updated." : "Inventory entry added.");
      closeSheet();
    },
    onError: () => void invalidateInventory(),
  });
  const form = useInventoryForm(
    initialItem ? draftFromItem(initialItem) : emptyDraft(),
    (values) => {
      if (!saveMutation.isPending)
        saveMutation.mutate({ values, item: sheet === "add" ? null : selected });
    },
  );
  const draft = useSelector(form.store, (state) => state.values);
  const removeMutation = useMutation({
    mutationFn: (item: InventoryItem) =>
      removeInventoryItem({ data: { inventoryItemID: item.id } }),
    onSuccess: async () => {
      await invalidateInventory();
      setStatus("Inventory entry removed.");
      closeSheet();
    },
  });
  const createProductMutation = useMutation({
    mutationFn: (name: string) =>
      addProduct({
        data: { name, default_unit_code: draft.unitCode || null, householdId: householdID },
      }),
    onSuccess: async (product) => {
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      form.setFieldValue("productID", String(product.id));
      productForm.reset();
    },
    onError: async (error, name) => {
      if (!(error instanceof Error) || !/already exists/i.test(error.message)) return;
      const latest = await queryClient.fetchQuery(productsQueryOptions(true, householdID));
      const existing = latest.products.find(
        (product) => product.normalized_name === normalizedProductName(name),
      );
      if (!existing) return;
      form.setFieldValue("productID", String(existing.id));
      form.setFieldValue("unitCode", (value) => value || existing.default_unit_code || "");
      productForm.reset();
      setStatus(`${existing.name} already exists, so it was selected for this entry.`);
      createProductMutation.reset();
    },
  });
  const productForm = useForm({
    defaultValues: { name: "" },
    onSubmit: ({ value }) => {
      if (value.name.trim() && !createProductMutation.isPending)
        createProductMutation.mutate(value.name);
    },
  });
  const newProductName = useSelector(productForm.store, (state) => state.values.name);
  const buyAgainMutation = useMutation({
    mutationFn: async (item: InventoryItem) => {
      const remembered = lastAmounts[item.id];
      return buyInventoryAgain({
        data: {
          product_id: item.product_id,
          quantity_value: remembered?.quantity ?? (item.quantity_value || 1),
          unit_code: remembered?.unit ?? item.unit_code,
          note: item.note,
        },
      });
    },
    onSuccess: ({ created }) => {
      void queryClient.invalidateQueries({ queryKey: ["shopping"] });
      setStatus(created ? "Added to Grocery." : "This item is already on Grocery.");
    },
  });

  const products = productsQuery.data?.products ?? [];
  const units = unitsQuery.data?.units ?? [];
  const activeProducts = products.filter((product) => !product.archived_at);
  const today = householdToday(timezone);
  const soonThrough = addDays(today, 3);

  const filteredItems = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return items.filter((item) => {
      if (needle && !`${item.product_name} ${item.note ?? ""}`.toLowerCase().includes(needle))
        return false;
      if (stockFilter === "in-stock" && item.quantity_value <= 0) return false;
      if (stockFilter === "used-up" && item.quantity_value > 0) return false;
      if (expiryFilter === "undated" && item.expiration_date !== null) return false;
      if (
        expiryFilter === "soon" &&
        (item.expiration_date === null || item.expiration_date > soonThrough)
      )
        return false;
      return true;
    });
  }, [expiryFilter, items, search, soonThrough, stockFilter]);
  const expiresSoon = filteredItems.filter(
    (item) =>
      item.quantity_value > 0 &&
      item.expiration_date !== null &&
      item.expiration_date <= soonThrough,
  );
  const expiresSoonIDs = new Set(expiresSoon.map((item) => item.id));
  const everythingElse = filteredItems.filter((item) => !expiresSoonIDs.has(item.id));

  function openAdd() {
    saveMutation.reset();
    setSelected(null);
    form.reset(emptyDraft(), { keepDefaultValues: true });
    setDimensionChanged(false);
    productForm.reset();
    setSheet("add");
  }

  function openAmount(item: InventoryItem) {
    saveMutation.reset();
    setSelected(item);
    form.reset(draftFromItem(item), { keepDefaultValues: true });
    setDimensionChanged(false);
    setSheet("amount");
  }

  function openDetails(item: InventoryItem) {
    saveMutation.reset();
    removeMutation.reset();
    setSelected(item);
    form.reset(draftFromItem(item), { keepDefaultValues: true });
    setConfirmRemove(false);
    setSheet("details");
  }

  function closeSheet() {
    setSheet(null);
    setConfirmRemove(false);
    saveMutation.reset();
    removeMutation.reset();
  }

  function setDraftValue(key: keyof ItemDraft, value: string) {
    form.setFieldValue(key, value);
  }

  function changeAmountUnit(nextUnit: string | null) {
    if (!nextUnit) return;
    const previousUnit = units.find((unit) => unit.code === draft.unitCode);
    const selectedUnit = units.find((unit) => unit.code === nextUnit);
    if (!previousUnit || !selectedUnit || previousUnit.dimension !== selectedUnit.dimension) {
      form.setFieldValue("unitCode", nextUnit);
      form.setFieldValue("quantityValue", "");
      setDimensionChanged(true);
      return;
    }
    const converted = convertQuantity(
      Number(draft.quantityValue),
      draft.unitCode,
      nextUnit,
      units.map((unit) => ({
        code: unit.code,
        dimension: unit.dimension,
        baseMultiplier: unit.base_multiplier,
      })),
    );
    form.setFieldValue("unitCode", nextUnit);
    form.setFieldValue("quantityValue", converted === null ? "" : String(roundQuantity(converted)));
    setDimensionChanged(false);
  }

  const validDraft =
    Number.isInteger(Number(draft.productID)) &&
    Number(draft.productID) > 0 &&
    draft.quantityValue.trim() !== "" &&
    Number.isFinite(Number(draft.quantityValue)) &&
    Number(draft.quantityValue) >= 0 &&
    Boolean(draft.unitCode);
  const amountUsesCount = units.find((unit) => unit.code === draft.unitCode)?.dimension === "count";
  const saveError = readableError(saveMutation.error);

  return (
    <section
      className={`${styles.workspace} ${createActionStyles.withAction}`}
      aria-labelledby="inventory-list-heading"
    >
      <h2 className={styles.visuallyHidden} id="inventory-list-heading">
        Inventory entries
      </h2>
      <div className={createActionStyles.row}>
        <Button className={createActionStyles.action} type="button" onClick={openAdd}>
          + Add what you have
        </Button>
      </div>
      <label className={styles.search}>
        <span className={styles.visuallyHidden}>Search what is at home</span>
        <span aria-hidden="true">⌕</span>
        <input
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          placeholder="Search what’s at home"
        />
      </label>
      <div className={styles.filters} aria-label="Inventory filters">
        <OptionField
          aria-label="Stock filter"
          value={stockFilter}
          onValueChange={(value) => value && setStockFilter(value)}
          options={
            [
              { value: "all", label: "All stock" },
              { value: "in-stock", label: "In stock" },
              { value: "used-up", label: "Used up" },
            ] as const
          }
        />
        <OptionField
          aria-label="Expiry filter"
          value={expiryFilter}
          onValueChange={(value) => value && setExpiryFilter(value)}
          options={
            [
              { value: "all", label: "Any expiry" },
              { value: "soon", label: "Use soon" },
              { value: "undated", label: "No date" },
            ] as const
          }
        />
      </div>
      {status && <output className={styles.status}>{status}</output>}
      {items.length === 0 ? (
        <div className={styles.empty}>
          <strong>Your shelves are ready.</strong>
          <p>Add the first thing you have. You can create a missing product along the way.</p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className={styles.empty}>
          <strong>No matching inventory.</strong>
          <button
            className={styles.textButton}
            type="button"
            onClick={() => {
              setSearch("");
              setStockFilter("all");
              setExpiryFilter("all");
            }}
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className={styles.groups}>
          {expiresSoon.length > 0 && (
            <InventoryGroup
              title="Use first"
              items={expiresSoon}
              onAmount={openAmount}
              onDetails={openDetails}
              onBuyAgain={(item) => buyAgainMutation.mutate(item)}
            />
          )}
          {everythingElse.length > 0 && (
            <InventoryGroup
              title={expiresSoon.length ? "Everything else" : "At home"}
              items={everythingElse}
              onAmount={openAmount}
              onDetails={openDetails}
              onBuyAgain={(item) => buyAgainMutation.mutate(item)}
            />
          )}
        </div>
      )}

      <BottomSheet
        open={sheet === "amount"}
        onOpenChange={(open) => !open && closeSheet()}
        title={selected?.product_name ?? "Change amount"}
        description={
          selected
            ? `Amount remaining · currently ${formatAmount(selected.quantity_value, selected.unit_symbol)}`
            : undefined
        }
        footer={
          <>
            <Button type="button" variant="secondary" onClick={closeSheet}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="inventory-amount"
              disabled={!validDraft || saveMutation.isPending}
            >
              {saveMutation.isPending ? "Saving…" : "Save amount"}
            </Button>
          </>
        }
      >
        <Form id="inventory-amount" formApi={form} className={styles.sheetFields}>
          <form.Field name="quantityValue">
            {(field) => (
              <Field.Root>
                <Field.Label>Amount remaining</Field.Label>
                <NumberField
                  onBlur={field.handleBlur}
                  min={0}
                  step={amountUsesCount ? 1 : "any"}
                  smallStep={amountUsesCount ? 1 : 0.1}
                  format={{ maximumFractionDigits: 6 }}
                  showStepper={amountUsesCount}
                  decrementLabel="Decrease amount"
                  incrementLabel="Increase amount"
                  value={field.state.value === "" ? null : Number(field.state.value)}
                  onValueChange={(value) => field.handleChange(value === null ? "" : String(value))}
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
                  onBlur={field.handleBlur}
                  value={field.state.value || null}
                  onValueChange={changeAmountUnit}
                  options={units.map((unit) => ({
                    value: unit.code,
                    label: `${unit.name} (${unit.symbol})`,
                  }))}
                  required
                />
              </Field.Root>
            )}
          </form.Field>
          {dimensionChanged && (
            <p className={styles.notice}>
              This unit measures something different. Enter a new measured amount before saving.
            </p>
          )}
          <div className={styles.inlineActions}>
            <button
              type="button"
              className={styles.textButton}
              onClick={() => setDraftValue("quantityValue", "0")}
            >
              Used it all
            </button>
            <button
              type="button"
              className={styles.textButton}
              onClick={() => selected && openDetails(selected)}
            >
              Item details →
            </button>
          </div>
          {saveError && (
            <p className={styles.error} role="alert">
              <strong>Couldn’t save the amount.</strong>
              <br />
              {saveError}
            </p>
          )}
        </Form>
      </BottomSheet>

      <BottomSheet
        open={sheet === "details"}
        onOpenChange={(open) => !open && closeSheet()}
        title={selected ? `${selected.product_name} details` : "Inventory details"}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={closeSheet}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="inventory-details"
              disabled={!validDraft || saveMutation.isPending}
            >
              {saveMutation.isPending ? "Saving…" : "Save details"}
            </Button>
          </>
        }
      >
        <Form id="inventory-details" formApi={form}>
          <InventoryFields form={form} products={products} units={units} />
        </Form>
        {saveError && (
          <p className={styles.error} role="alert">
            {saveError}
          </p>
        )}
        <button
          type="button"
          className={styles.detailLink}
          onClick={() => selected && openAmount(selected)}
        >
          Adjust amount <span>→</span>
        </button>
        <button
          type="button"
          className={styles.detailLink}
          onClick={() => {
            const productID = draft.productID;
            openAdd();
            form.setFieldValue("productID", productID);
          }}
        >
          Add another batch <span>→</span>
        </button>
        <div className={styles.dangerZone}>
          <button
            type="button"
            className={styles.dangerLink}
            onClick={() => {
              removeMutation.reset();
              setConfirmRemove(true);
            }}
          >
            Remove this inventory entry
          </button>
          <ConfirmationDialog
            open={confirmRemove}
            onOpenChange={setConfirmRemove}
            title="Remove this inventory entry?"
            description={`Remove ${selected?.product_name ?? "this entry"} from your inventory? This cannot be undone.`}
            confirmLabel="Remove entry"
            cancelLabel="Keep it"
            pendingLabel="Removing…"
            pending={removeMutation.isPending}
            error={readableError(removeMutation.error)}
            onConfirm={() => {
              if (selected) removeMutation.mutate(selected);
            }}
          />
        </div>
      </BottomSheet>

      <BottomSheet
        open={sheet === "add"}
        onOpenChange={(open) => !open && closeSheet()}
        title="Add what you have"
        description="Keep separate entries for different expiry dates or notes."
        footer={
          <>
            <Button type="button" variant="secondary" onClick={closeSheet}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="inventory-add"
              disabled={!validDraft || saveMutation.isPending}
            >
              {saveMutation.isPending ? "Adding…" : "Add to inventory"}
            </Button>
          </>
        }
      >
        <Form id="inventory-add" formApi={form}>
          <InventoryFields form={form} products={activeProducts} units={units} />
        </Form>
        <div className={styles.createProduct}>
          <p>Can’t find the product? Create it without losing this entry.</p>
          <Form formApi={productForm} className={styles.inlineCreate}>
            <productForm.Field name="name">
              {(field) => (
                <Field.Root>
                  <Field.Control
                    aria-label="New product name"
                    placeholder="New product name"
                    value={field.state.value}
                    onValueChange={field.handleChange}
                    onBlur={field.handleBlur}
                    required
                  />
                </Field.Root>
              )}
            </productForm.Field>
            <Button
              type="submit"
              variant="secondary"
              disabled={!newProductName.trim() || createProductMutation.isPending}
            >
              {createProductMutation.isPending ? "Creating…" : "Create product"}
            </Button>
          </Form>
          {readableError(createProductMutation.error) && (
            <p className={styles.error} role="alert">
              {readableError(createProductMutation.error)}
            </p>
          )}
        </div>
        {saveError && (
          <p className={styles.error} role="alert">
            {saveError}
          </p>
        )}
      </BottomSheet>
    </section>
  );
}

function InventoryFields({
  form,
  products,
  units,
}: {
  form: ReturnType<typeof useInventoryForm>;
  products: Array<{
    id: number;
    name: string;
    archived_at: string | null;
    default_unit_code: string | null;
  }>;
  units: Array<{ code: string; name: string; symbol: string }>;
}) {
  return (
    <div className={styles.sheetFields}>
      <form.Field name="productID">
        {(field) => (
          <Field.Root>
            <Field.Label>Product</Field.Label>
            <OptionField
              onBlur={field.handleBlur}
              searchable
              value={field.state.value || null}
              onValueChange={(value) => {
                field.handleChange(value ?? "");
                const product = products.find((item) => String(item.id) === value);
                if (product?.default_unit_code)
                  form.setFieldValue("unitCode", product.default_unit_code);
              }}
              options={products.map((product) => ({
                value: String(product.id),
                label: product.archived_at ? `${product.name} (archived)` : product.name,
              }))}
              searchPlaceholder="Search products…"
              emptyMessage="No products found."
              required
            />
          </Field.Root>
        )}
      </form.Field>
      <div className={styles.fieldGrid}>
        <form.Field name="quantityValue">
          {(field) => (
            <Field.Root>
              <Field.Label>Quantity</Field.Label>
              <Field.Control
                onBlur={field.handleBlur}
                type="number"
                min="0"
                step="any"
                value={field.state.value}
                onValueChange={field.handleChange}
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
                onBlur={field.handleBlur}
                value={field.state.value || null}
                onValueChange={(value) => field.handleChange(value ?? "")}
                options={units.map((unit) => ({
                  value: unit.code,
                  label: `${unit.name} (${unit.symbol})`,
                }))}
                required
              />
            </Field.Root>
          )}
        </form.Field>
      </div>
      <form.Field name="expirationDate">
        {(field) => (
          <Field.Root>
            <Field.Label>Use by</Field.Label>
            <Field.Control
              onBlur={field.handleBlur}
              type="date"
              value={field.state.value}
              onValueChange={field.handleChange}
            />
          </Field.Root>
        )}
      </form.Field>
      <form.Field name="note">
        {(field) => (
          <Field.Root>
            <Field.Label>Note</Field.Label>
            <Field.Control
              onBlur={field.handleBlur}
              value={field.state.value}
              onValueChange={field.handleChange}
              placeholder="e.g. opened · top fridge shelf"
            />
          </Field.Root>
        )}
      </form.Field>
    </div>
  );
}

function InventoryGroup({
  title,
  items,
  onAmount,
  onDetails,
  onBuyAgain,
}: {
  title: string;
  items: InventoryItem[];
  onAmount: (item: InventoryItem) => void;
  onDetails: (item: InventoryItem) => void;
  onBuyAgain: (item: InventoryItem) => void;
}) {
  return (
    <section className={styles.group}>
      <h2>{title}</h2>
      <ul className={styles.list}>
        {items.map((item) => (
          <li className={styles.row} key={item.id}>
            <button
              type="button"
              className={styles.rowInfo}
              onClick={() => onDetails(item)}
              aria-label={`Open ${item.product_name} details`}
            >
              <strong>{item.product_name}</strong>
              <span>
                {item.expiration_date
                  ? `Use by ${formatDay(item.expiration_date, { month: "short", day: "numeric" })}`
                  : "No expiry recorded"}
                {item.note ? ` · ${item.note}` : ""}
              </span>
            </button>
            {item.quantity_value > 0 ? (
              <button
                type="button"
                className={styles.amount}
                aria-label={`Change ${item.product_name} amount`}
                onClick={() => onAmount(item)}
              >
                <strong>{item.quantity_value}</strong>
                <span>{displayUnit(item.quantity_value, item.unit_symbol)}</span>
              </button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                className={styles.buyAgain}
                onClick={() => onBuyAgain(item)}
              >
                Buy again
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
