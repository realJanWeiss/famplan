import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { BottomSheet } from "../../components/ui/bottom-sheet";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { OptionField } from "../../components/ui/option-field";
import { addDays, formatDay, householdToday } from "../../lib/dates";
import { useSession } from "../auth/use-session";
import { convertQuantity, roundQuantity } from "../products/quantity";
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
  const [draft, setDraft] = useState<ItemDraft>(() =>
    initialItem ? draftFromItem(initialItem) : emptyDraft(),
  );
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [expiryFilter, setExpiryFilter] = useState<ExpiryFilter>("all");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [newProductName, setNewProductName] = useState("");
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
      addProduct({ data: { name, default_unit_code: draft.unitCode || null } }),
    onSuccess: async (product) => {
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      setDraft((value) => ({ ...value, productID: String(product.id) }));
      setNewProductName("");
    },
    onError: async (error, name) => {
      if (!(error instanceof Error) || !/already exists/i.test(error.message)) return;
      const latest = await queryClient.fetchQuery(productsQueryOptions(true, householdID));
      const existing = latest.products.find(
        (product) => product.normalized_name === normalizedProductName(name),
      );
      if (!existing) return;
      setDraft((value) => ({
        ...value,
        productID: String(existing.id),
        unitCode: value.unitCode || existing.default_unit_code || "",
      }));
      setNewProductName("");
      setStatus(`${existing.name} already exists, so it was selected for this entry.`);
      createProductMutation.reset();
    },
  });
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
    setDraft(emptyDraft());
    setDimensionChanged(false);
    setNewProductName("");
    setSheet("add");
  }

  function openAmount(item: InventoryItem) {
    saveMutation.reset();
    setSelected(item);
    setDraft(draftFromItem(item));
    setDimensionChanged(false);
    setSheet("amount");
  }

  function openDetails(item: InventoryItem) {
    saveMutation.reset();
    removeMutation.reset();
    setSelected(item);
    setDraft(draftFromItem(item));
    setConfirmRemove(false);
    setSheet("details");
  }

  function closeSheet() {
    setSheet(null);
    setConfirmRemove(false);
    saveMutation.reset();
    removeMutation.reset();
  }

  function setDraftValue<Key extends keyof ItemDraft>(key: Key, value: ItemDraft[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function changeAmountUnit(nextUnit: string | null) {
    if (!nextUnit) return;
    const previousUnit = units.find((unit) => unit.code === draft.unitCode);
    const selectedUnit = units.find((unit) => unit.code === nextUnit);
    if (!previousUnit || !selectedUnit || previousUnit.dimension !== selectedUnit.dimension) {
      setDraft((current) => ({ ...current, unitCode: nextUnit, quantityValue: "" }));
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
    setDraft((current) => ({
      ...current,
      unitCode: nextUnit,
      quantityValue: converted === null ? "" : String(roundQuantity(converted)),
    }));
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
    <section className={styles.workspace} aria-labelledby="inventory-list-heading">
      <h2 className={styles.visuallyHidden} id="inventory-list-heading">
        Inventory entries
      </h2>
      <div className={styles.toolbar}>
        <label className={styles.search}>
          <span className={styles.visuallyHidden}>Search what is at home</span>
          <span aria-hidden="true">⌕</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
            placeholder="Search what’s at home"
          />
        </label>
        <Button type="button" onClick={openAdd}>
          + Add what you have
        </Button>
      </div>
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
          <Button type="button" onClick={openAdd}>
            + Add your first item
          </Button>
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
            ? `Amount remaining · currently ${selected.quantity_value} ${selected.unit_symbol}`
            : undefined
        }
        footer={
          <>
            <Button type="button" variant="secondary" onClick={closeSheet}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!validDraft || saveMutation.isPending}
              onClick={() => saveMutation.mutate({ values: draft, item: selected })}
            >
              {saveMutation.isPending ? "Saving…" : "Save amount"}
            </Button>
          </>
        }
      >
        <div className={styles.sheetFields}>
          <Field.Root>
            <Field.Label>Amount remaining</Field.Label>
            {amountUsesCount ? (
              <div className={styles.stepper}>
                <button
                  type="button"
                  aria-label="Decrease amount"
                  onClick={() =>
                    setDraftValue(
                      "quantityValue",
                      String(Math.max(0, roundQuantity((Number(draft.quantityValue) || 0) - 1))),
                    )
                  }
                >
                  −
                </button>
                <Field.Control
                  type="number"
                  min="0"
                  step="1"
                  value={draft.quantityValue}
                  onValueChange={(value) => setDraftValue("quantityValue", value)}
                  required
                />
                <button
                  type="button"
                  aria-label="Increase amount"
                  onClick={() =>
                    setDraftValue(
                      "quantityValue",
                      String(roundQuantity((Number(draft.quantityValue) || 0) + 1)),
                    )
                  }
                >
                  +
                </button>
              </div>
            ) : (
              <Field.Control
                type="number"
                min="0"
                step="any"
                value={draft.quantityValue}
                onValueChange={(value) => setDraftValue("quantityValue", value)}
                required
              />
            )}
          </Field.Root>
          <Field.Root>
            <Field.Label>Unit</Field.Label>
            <OptionField
              value={draft.unitCode || null}
              onValueChange={changeAmountUnit}
              options={units.map((unit) => ({
                value: unit.code,
                label: `${unit.name} (${unit.symbol})`,
              }))}
              required
            />
          </Field.Root>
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
        </div>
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
              type="button"
              disabled={!validDraft || saveMutation.isPending}
              onClick={() => saveMutation.mutate({ values: draft, item: selected })}
            >
              {saveMutation.isPending ? "Saving…" : "Save details"}
            </Button>
          </>
        }
      >
        <InventoryFields
          draft={draft}
          setDraftValue={setDraftValue}
          products={products}
          units={units}
        />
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
            setDraft((value) => ({ ...value, productID }));
          }}
        >
          Add another batch <span>→</span>
        </button>
        <div className={styles.dangerZone}>
          {confirmRemove ? (
            <div className={styles.confirm}>
              <p>Remove this inventory entry? This cannot be undone.</p>
              <Button type="button" variant="secondary" onClick={() => setConfirmRemove(false)}>
                Keep it
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={removeMutation.isPending}
                onClick={() => selected && removeMutation.mutate(selected)}
              >
                Remove entry
              </Button>
            </div>
          ) : (
            <button
              type="button"
              className={styles.dangerLink}
              onClick={() => setConfirmRemove(true)}
            >
              Remove this inventory entry
            </button>
          )}
          {readableError(removeMutation.error) && (
            <p className={styles.error} role="alert">
              {readableError(removeMutation.error)}
            </p>
          )}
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
              type="button"
              disabled={!validDraft || saveMutation.isPending}
              onClick={() => saveMutation.mutate({ values: draft, item: null })}
            >
              {saveMutation.isPending ? "Adding…" : "Add to inventory"}
            </Button>
          </>
        }
      >
        <InventoryFields
          draft={draft}
          setDraftValue={setDraftValue}
          products={activeProducts}
          units={units}
        />
        <div className={styles.createProduct}>
          <p>Can’t find the product? Create it without losing this entry.</p>
          <div className={styles.inlineCreate}>
            <Field.Control
              aria-label="New product name"
              placeholder="New product name"
              value={newProductName}
              onValueChange={setNewProductName}
            />
            <Button
              type="button"
              variant="secondary"
              disabled={!newProductName.trim() || createProductMutation.isPending}
              onClick={() => createProductMutation.mutate(newProductName)}
            >
              {createProductMutation.isPending ? "Creating…" : "Create product"}
            </Button>
          </div>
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
  draft,
  setDraftValue,
  products,
  units,
}: {
  draft: ItemDraft;
  setDraftValue: <Key extends keyof ItemDraft>(key: Key, value: ItemDraft[Key]) => void;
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
      <Field.Root>
        <Field.Label>Product</Field.Label>
        <OptionField
          searchable
          value={draft.productID || null}
          onValueChange={(value) => {
            setDraftValue("productID", value ?? "");
            const product = products.find((item) => String(item.id) === value);
            if (product?.default_unit_code) setDraftValue("unitCode", product.default_unit_code);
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
      <div className={styles.fieldGrid}>
        <Field.Root>
          <Field.Label>Quantity</Field.Label>
          <Field.Control
            type="number"
            min="0"
            step="any"
            value={draft.quantityValue}
            onValueChange={(value) => setDraftValue("quantityValue", value)}
            required
          />
        </Field.Root>
        <Field.Root>
          <Field.Label>Unit</Field.Label>
          <OptionField
            value={draft.unitCode || null}
            onValueChange={(value) => setDraftValue("unitCode", value ?? "")}
            options={units.map((unit) => ({
              value: unit.code,
              label: `${unit.name} (${unit.symbol})`,
            }))}
            required
          />
        </Field.Root>
      </div>
      <Field.Root>
        <Field.Label>Use by</Field.Label>
        <Field.Control
          type="date"
          value={draft.expirationDate}
          onValueChange={(value) => setDraftValue("expirationDate", value)}
        />
      </Field.Root>
      <Field.Root>
        <Field.Label>Note</Field.Label>
        <Field.Control
          value={draft.note}
          onValueChange={(value) => setDraftValue("note", value)}
          placeholder="e.g. opened · top fridge shelf"
        />
      </Field.Root>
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
                <span>{item.unit_symbol}</span>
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
