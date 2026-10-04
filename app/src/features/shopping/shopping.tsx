import { Field } from "../../components/ui/field";
import { OptionField } from "../../components/ui/option-field";
import { useForm, useSelector } from "@tanstack/react-form";
import { Form } from "../../components/ui/form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import createActionStyles from "../../components/ui/list-create-action.module.css";
import { BottomSheet } from "../../components/ui/bottom-sheet";
import { useSession } from "../auth/use-session";
import { productsQueryOptions, unitsQueryOptions } from "../products/queries";
import { formatAmount } from "../products/format-unit";
import { addProduct } from "../products/server";
import {
  addShoppingList,
  addShoppingListItem,
  editShoppingList,
  editShoppingListItem,
  removeShoppingList,
  removeShoppingListItem,
  getShoppingTransfers,
  putAwayShopping,
} from "./server";
import { shoppingListsQueryOptions } from "./queries";
import { GroceryBuilder } from "./grocery-builder";
import { useOfflineChecks } from "./use-offline-checks";
import type { ShoppingListItem } from "./service";
import styles from "./shopping.module.css";

type ItemDraft = {
  productSearch: string;
  id?: number;
  shopping_list_id: number;
  product_id: string;
  quantity_value: string;
  unit_code: string;
  note: string;
};
type PurchaseDraft = {
  item: ShoppingListItem;
  selected: boolean;
  quantity: string;
  unit: string;
  expiry: string;
  note: string;
};

export function ShoppingPanel() {
  const session = useSession();
  const householdID = session.household?.id;
  const queryClient = useQueryClient();
  const shopping = useQuery(shoppingListsQueryOptions(householdID));
  const productQuery = useQuery(productsQueryOptions(true, householdID));
  const unitQuery = useQuery(unitsQueryOptions);
  const transfers = useQuery({
    queryKey: ["shopping-transfers", householdID],
    queryFn: getShoppingTransfers,
    enabled: !!householdID,
  });
  const offline = useOfflineChecks(
    session.user?.id,
    householdID,
    session.household?.name ?? "Household",
    shopping.data?.lists,
  );
  const [selectedListID, setSelectedListID] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [itemOpen, setItemOpen] = useState(false);
  const [listsOpen, setListsOpen] = useState(false);
  const [editingListId, setEditingListId] = useState<number | null>(null);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [error, setError] = useState("");
  const lists = offline.lists;
  const activeList =
    lists.find((l) => l.id === (selectedListID ?? offline.snapshot?.selectedListId)) ?? lists[0];
  const units = unitQuery.data?.units ?? [];
  const products = productQuery.data?.products ?? [];
  const pending = offline.snapshot?.intents ?? {};
  const items = (activeList?.items ?? []).filter((i) =>
    i.product_name.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );
  const eligible = (activeList?.items ?? []).filter((i) => i.checked_at && !i.transferred);
  const canWrite = offline.online && !!householdID;
  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["shopping-lists"] }),
      queryClient.invalidateQueries({ queryKey: ["shopping-transfers"] }),
      queryClient.invalidateQueries({ queryKey: ["inventory"] }),
    ]);
  }
  const mutation = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => {
      if (!navigator.onLine) throw new Error("Connect to save. Your draft is kept here.");
      return fn();
    },
    onSuccess: refresh,
    onError: (e) => setError(e.message),
  });
  const busy = mutation.isPending;
  const run = (fn: () => Promise<unknown>) => {
    setError("");
    mutation.mutate(fn);
  };
  const listForm = useForm({
    defaultValues: { name: "" },
    onSubmit: ({ value }) => {
      if (!canWrite || busy) return;
      run(async () => {
        const result = editingListId
          ? await editShoppingList({
              data: { shoppingListID: editingListId, name: value.name },
            })
          : await addShoppingList({ data: { name: value.name } });
        selectList(result.id);
        listForm.reset({ name: "" }, { keepDefaultValues: true });
        setEditingListId(null);
      });
    },
  });
  const itemForm = useForm({
    defaultValues: {
      productSearch: "",
      shopping_list_id: 0,
      product_id: "",
      quantity_value: "1",
      unit_code: "pcs",
      note: "",
    } as ItemDraft,
    onSubmit: ({ value }) => {
      if (!canWrite || busy) return;
      run(async () => {
        const input = {
          shopping_list_id: value.shopping_list_id,
          product_id: Number(value.product_id),
          quantity_value: Number(value.quantity_value),
          unit_code: value.unit_code,
          note: value.note.trim() || null,
        };
        if (value.id)
          await editShoppingListItem({ data: { shoppingListItemID: value.id, ...input } });
        else await addShoppingListItem({ data: input });
        setItemOpen(false);
      });
    },
  });
  const purchaseForm = useForm({
    defaultValues: { items: [] as PurchaseDraft[] },
    onSubmit: ({ value }) => {
      if (!canWrite || busy || offline.pending || !value.items.some((item) => item.selected))
        return;
      run(async () => {
        await putAwayShopping({
          data: {
            items: value.items
              .filter((p) => p.selected)
              .map((p) => ({
                shopping_list_item_id: p.item.id,
                expected_revision: p.item.revision,
                quantity_value: Number(p.quantity),
                unit_code: p.unit,
                expiration_date: p.expiry || null,
                note: p.note || null,
              })),
          },
        });
        setPurchaseOpen(false);
      });
    },
  });
  const draft = useSelector(itemForm.store, (state) => state.values);
  const productSearch = draft.productSearch;
  const purchase = useSelector(purchaseForm.store, (state) => state.values.items);
  function selectList(id: number) {
    setSelectedListID(id);
    offline.selectList(id);
    setSearch("");
  }
  function openItem(item?: ShoppingListItem) {
    if (!activeList) return;
    setError("");
    itemForm.setFieldValue("productSearch", "");
    setItemOpen(true);
    itemForm.reset(
      item
        ? {
            productSearch: "",
            id: item.id,
            shopping_list_id: item.shopping_list_id,
            product_id: String(item.product_id),
            quantity_value: String(item.quantity_value),
            unit_code: item.unit_code,
            note: item.note ?? "",
          }
        : {
            productSearch: "",
            shopping_list_id: activeList.id,
            product_id: "",
            quantity_value: "1",
            unit_code: "pcs",
            note: "",
          },
      { keepDefaultValues: true },
    );
  }
  async function createProduct() {
    const normalized = productSearch.trim().replace(/\s+/g, " ").toLocaleLowerCase();
    let product = products.find((p) => p.name.toLocaleLowerCase() === normalized);
    if (!product) {
      try {
        product = await addProduct({
          data: {
            name: productSearch,
            default_unit_code: draft.unit_code ?? "pcs",
            householdId: householdID,
          },
        });
      } catch (e) {
        const fresh = await productQuery.refetch();
        product = fresh.data?.products.find((p) => p.name.toLocaleLowerCase() === normalized);
        if (!product) throw e;
      }
    }
    if (product) {
      itemForm.setFieldValue("product_id", String(product.id));
      itemForm.setFieldValue("unit_code", (unit) => product.default_unit_code ?? unit);
    }
    await queryClient.invalidateQueries({ queryKey: ["products"] });
    itemForm.setFieldValue("productSearch", "");
  }
  const feedback = error || offline.storageError;
  return (
    <section className={`${styles.content} ${createActionStyles.withAction}`} aria-label="Shopping">
      <div className={styles.toolbar}>
        <div>
          <span className={styles.eyebrow}>Your shared list</span>
          <h2>{activeList?.name ?? "Shop"}</h2>
        </div>
        <div className={styles.headerActions}>
          <Button
            variant="secondary"
            onClick={() => {
              setError("");
              setListsOpen(true);
            }}
          >
            Lists
          </Button>
          <Button
            className={createActionStyles.action}
            disabled={!canWrite || !activeList}
            onClick={() => openItem()}
          >
            Add item
          </Button>
        </div>
      </div>
      <label className={styles.search}>
        <span className={styles.srOnly}>Search shopping items</span>
        <input
          type="search"
          placeholder="Find on this list…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <output className={styles.sync}>
        {!offline.online
          ? "Offline · saved list. Checks will sync when connected."
          : offline.pending
            ? `${offline.pending} check${offline.pending === 1 ? "" : "s"} waiting to sync or review`
            : "Checks synced"}
      </output>
      {feedback && !itemOpen && !purchaseOpen && !listsOpen && (
        <p role="alert" className={styles.error}>
          {feedback}
        </p>
      )}
      {shopping.isPending && !activeList && <p>Loading your lists…</p>}
      {shopping.isError && !activeList && (
        <p role="alert">
          Could not load shopping.{" "}
          <Button variant="secondary" onClick={() => void shopping.refetch()}>
            Retry
          </Button>
        </p>
      )}
      {activeList && items.length === 0 && (
        <p className={styles.empty}>
          {search
            ? "No items match your search."
            : "Your list is clear. Add what your household needs."}
        </p>
      )}
      <ul className={styles.itemList}>
        {items.map((item) => {
          const intent = pending[item.id];
          const checked = intent?.status === "pending" ? intent.checked : !!item.checked_at;
          return (
            <li key={item.id} className={`${styles.row} ${checked ? styles.checked : ""}`}>
              <label className={styles.checkTarget}>
                <input
                  type="checkbox"
                  aria-label={`${checked ? "Uncheck" : "Check"} ${item.product_name}`}
                  checked={checked}
                  onChange={(e) => offline.check(item, e.target.checked)}
                />
                <span aria-hidden="true">{checked ? "✓" : ""}</span>
              </label>
              <div className={styles.rowCopy}>
                <strong>{item.product_name}</strong>
                <span>
                  {formatAmount(item.quantity_value, item.unit_symbol)}
                  {item.note ? ` · ${item.note}` : ""}
                </span>
                {item.transferred && (
                  <small>
                    Put away ·{" "}
                    <a href={`/app/inventory?item=${item.transfer_inventory_item_id}`}>
                      At home entry
                    </a>
                  </small>
                )}
                {intent && (
                  <output>
                    {intent.status === "pending"
                      ? "Pending sync"
                      : intent.message || "Needs review"}
                  </output>
                )}
                {intent && intent.status !== "pending" && (
                  <div className={styles.actions}>
                    <Button variant="secondary" onClick={() => offline.check(item, intent.checked)}>
                      Retry {intent.checked ? "check" : "uncheck"}
                    </Button>
                    <Button variant="secondary" onClick={() => offline.discard(item.id)}>
                      Keep latest
                    </Button>
                  </div>
                )}
              </div>
              <Button
                variant="secondary"
                className={styles.detailButton}
                aria-label={`Edit ${item.product_name}`}
                onClick={() => openItem(item)}
              >
                Details
              </Button>
            </li>
          );
        })}
      </ul>
      <div className={styles.putAway}>
        <div>
          <strong>{eligible.length} ready to put away</strong>
          <p>Review what you actually bought.</p>
        </div>
        <Button
          disabled={!canWrite || !!offline.pending || !eligible.length}
          onClick={() => {
            setError("");
            setPurchaseOpen(true);
            purchaseForm.reset(
              {
                items: eligible.map((item) => ({
                  item,
                  selected: true,
                  quantity: String(item.quantity_value),
                  unit: item.unit_code,
                  expiry: "",
                  note: item.note ?? "",
                })),
              },
              { keepDefaultValues: true },
            );
          }}
        >
          Put away
        </Button>
      </div>
      {!!transfers.data?.receipts.length && (
        <details className={styles.disclosure}>
          <summary>Recently put away</summary>
          <ul className={styles.receipts}>
            {transfers.data.receipts.map((r) => (
              <li key={r.id}>
                <strong>{r.productName}</strong> · {formatAmount(r.quantityValue, r.unitCode)}
                <small>
                  {new Date(r.createdAt).toLocaleDateString()} ·{" "}
                  {r.inventoryExists ? (
                    <a href={`/app/inventory?item=${r.inventoryItemId}`}>Correct At home entry</a>
                  ) : (
                    "Inventory entry removed · purchase stays recorded"
                  )}
                </small>
              </li>
            ))}
          </ul>
        </details>
      )}
      <details className={styles.disclosure}>
        <summary>Review groceries from meals</summary>
        {offline.online ? (
          <GroceryBuilder />
        ) : (
          <p>Connect to review groceries. Your checks remain saved.</p>
        )}
      </details>

      <BottomSheet
        open={listsOpen}
        onOpenChange={setListsOpen}
        title="Shopping lists"
        description="Choose a list or manage custom lists. Grocery is permanent."
      >
        <div className={styles.sheetContent}>
          {lists.map((list) => (
            <div key={list.id} className={styles.listChoice}>
              <Button
                variant="secondary"
                onClick={() => {
                  selectList(list.id);
                  setListsOpen(false);
                }}
              >
                {list.name}
                {activeList?.id === list.id ? " ✓" : ""}
              </Button>
              {!list.system_key && (
                <>
                  <Button
                    variant="secondary"
                    disabled={!canWrite}
                    onClick={() => {
                      setEditingListId(list.id);
                      listForm.reset({ name: list.name }, { keepDefaultValues: true });
                    }}
                  >
                    Rename
                  </Button>
                  <Button
                    variant="danger"
                    disabled={!canWrite || busy}
                    onClick={() =>
                      run(async () => {
                        await removeShoppingList({ data: { shoppingListID: list.id } });
                        setEditingListId(null);
                        listForm.reset({ name: "" }, { keepDefaultValues: true });
                      })
                    }
                  >
                    Delete {list.name}
                  </Button>
                </>
              )}
            </div>
          ))}
          <p>Deleting a custom list removes its items. Put-away receipts remain available.</p>
          <Form formApi={listForm} className={styles.form}>
            <listForm.Field name="name">
              {(field) => (
                <Field.Root>
                  <Field.Label>{editingListId ? "New list name" : "Custom list name"}</Field.Label>
                  <Field.Control
                    required
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                  />
                </Field.Root>
              )}
            </listForm.Field>
            <div className={styles.actions}>
              <Button disabled={!canWrite || busy}>
                {editingListId ? "Save list name" : "Create list"}
              </Button>
              {editingListId && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setEditingListId(null);
                    listForm.reset({ name: "" }, { keepDefaultValues: true });
                  }}
                >
                  Cancel rename
                </Button>
              )}
            </div>
          </Form>
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
        </div>
      </BottomSheet>
      <BottomSheet
        open={itemOpen}
        onOpenChange={(open) => {
          if (!open) setItemOpen(false);
        }}
        title={draft.id ? "Shopping item details" : "Add to your list"}
        description="Choose a product and the amount to buy."
      >
        {itemOpen && (
          <Form formApi={itemForm} className={styles.form}>
            <itemForm.Field name="productSearch">
              {(field) => (
                <Field.Root>
                  <Field.Label>Find a product</Field.Label>
                  <Field.Control
                    type="search"
                    value={field.state.value}
                    onValueChange={field.handleChange}
                    onBlur={field.handleBlur}
                    placeholder="Search or create a product"
                  />
                </Field.Root>
              )}
            </itemForm.Field>
            <itemForm.Field name="product_id">
              {(field) => (
                <Field.Root>
                  <Field.Label>Product</Field.Label>
                  <OptionField
                    required
                    value={field.state.value || null}
                    onBlur={field.handleBlur}
                    onValueChange={(value) => {
                      field.handleChange(value ?? "");
                      const product = products.find((p) => String(p.id) === value);
                      itemForm.setFieldValue(
                        "unit_code",
                        (unit) => product?.default_unit_code ?? unit,
                      );
                    }}
                    placeholder="Choose product"
                    options={products
                      .filter(
                        (p) =>
                          (!p.archived_at || String(p.id) === draft.product_id) &&
                          (String(p.id) === draft.product_id ||
                            p.name.toLocaleLowerCase().includes(productSearch.toLocaleLowerCase())),
                      )
                      .map((p) => ({ value: String(p.id), label: p.name }))}
                  />
                </Field.Root>
              )}
            </itemForm.Field>
            {productSearch.trim() && (
              <Button
                type="button"
                variant="secondary"
                disabled={!canWrite || busy}
                onClick={() => run(createProduct)}
              >
                Use or create “{productSearch.trim()}”
              </Button>
            )}
            <div className={styles.twoColumns}>
              <itemForm.Field name="quantity_value">
                {(field) => (
                  <Field.Root>
                    <Field.Label>Quantity</Field.Label>
                    <Field.Control
                      required
                      type="number"
                      min="0"
                      step="any"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                    />
                  </Field.Root>
                )}
              </itemForm.Field>
              <itemForm.Field name="unit_code">
                {(field) => (
                  <Field.Root>
                    <Field.Label>Unit</Field.Label>
                    <OptionField
                      required
                      value={field.state.value || null}
                      onBlur={field.handleBlur}
                      onValueChange={(value) => field.handleChange(value ?? "")}
                      options={units.map((u) => ({
                        value: u.code,
                        label: `${u.name} (${u.symbol})`,
                      }))}
                    />
                  </Field.Root>
                )}
              </itemForm.Field>
            </div>
            <itemForm.Field name="shopping_list_id">
              {(field) => (
                <Field.Root>
                  <Field.Label>Shopping list</Field.Label>
                  <OptionField
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onValueChange={(value) => {
                      if (value !== null) field.handleChange(value);
                    }}
                    options={lists.map((l) => ({ value: l.id, label: l.name }))}
                    required
                  />
                </Field.Root>
              )}
            </itemForm.Field>
            <itemForm.Field name="note">
              {(field) => (
                <Field.Root>
                  <Field.Label>Note</Field.Label>
                  <Field.Control
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                </Field.Root>
              )}
            </itemForm.Field>
            {!offline.online && <p>Offline · your draft stays here. Connect to save.</p>}
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
            <div className={styles.actions}>
              <Button disabled={!canWrite || busy}>
                {busy ? "Saving…" : draft.id ? "Save changes" : "Add item"}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setItemOpen(false)}>
                Cancel
              </Button>
              {draft.id && (
                <Button
                  type="button"
                  variant="danger"
                  disabled={!canWrite || busy}
                  onClick={() =>
                    run(async () => {
                      await removeShoppingListItem({ data: { shoppingListItemID: draft.id! } });
                      setItemOpen(false);
                    })
                  }
                >
                  Remove item
                </Button>
              )}
            </div>
          </Form>
        )}
      </BottomSheet>
      <BottomSheet
        open={purchaseOpen}
        onOpenChange={(open) => {
          if (!open) setPurchaseOpen(false);
        }}
        title="Put away your shopping"
        description="Review the actual amount bought. Changing units does not convert the list amount."
      >
        {purchaseOpen && (
          <Form formApi={purchaseForm} className={styles.form}>
            {purchase.map((item, index) => (
              <purchaseForm.Field key={item.item.id} name={`items[${index}]`}>
                {(field) => {
                  const p = field.state.value;
                  const change = (patch: Partial<PurchaseDraft>) =>
                    field.handleChange({ ...p, ...patch });
                  return (
                    <fieldset className={styles.purchase}>
                      <legend>
                        <label className={styles.purchaseLabel}>
                          <input
                            type="checkbox"
                            checked={p.selected}
                            onBlur={field.handleBlur}
                            onChange={(e) => change({ selected: e.target.checked })}
                          />
                          {p.item.product_name}
                        </label>
                      </legend>
                      <p>On list: {formatAmount(p.item.quantity_value, p.item.unit_symbol)}</p>
                      <div className={styles.twoColumns}>
                        <Field.Root>
                          <Field.Label>Actually bought</Field.Label>
                          <Field.Control
                            onBlur={field.handleBlur}
                            required={p.selected}
                            disabled={!p.selected}
                            type="number"
                            min="0"
                            step="any"
                            value={p.quantity}
                            onChange={(e) => change({ quantity: e.target.value })}
                          />
                        </Field.Root>
                        <Field.Root>
                          <Field.Label>Bought unit</Field.Label>
                          <OptionField
                            onBlur={field.handleBlur}
                            disabled={!p.selected}
                            value={p.unit || null}
                            onValueChange={(value) => change({ unit: value ?? "", quantity: "" })}
                            options={units.map((u) => ({
                              value: u.code,
                              label: `${u.name} (${u.symbol})`,
                            }))}
                            required={p.selected}
                          />
                        </Field.Root>
                      </div>
                      <Field.Root>
                        <Field.Label>Expiry (optional)</Field.Label>
                        <Field.Control
                          onBlur={field.handleBlur}
                          disabled={!p.selected}
                          type="date"
                          value={p.expiry}
                          onChange={(e) => change({ expiry: e.target.value })}
                        />
                      </Field.Root>
                      <Field.Root>
                        <Field.Label>Inventory note</Field.Label>
                        <Field.Control
                          onBlur={field.handleBlur}
                          disabled={!p.selected}
                          value={p.note}
                          onChange={(e) => change({ note: e.target.value })}
                        />
                      </Field.Root>
                    </fieldset>
                  );
                }}
              </purchaseForm.Field>
            ))}
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
            <p>
              The selected batch is saved together. Correct amounts afterwards through Recently put
              away.
            </p>
            <div className={styles.actions}>
              <Button
                disabled={
                  !canWrite || !!offline.pending || busy || !purchase.some((p) => p.selected)
                }
              >
                {busy ? "Putting away…" : "Confirm put-away"}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setPurchaseOpen(false)}>
                Cancel
              </Button>
            </div>
          </Form>
        )}
      </BottomSheet>
    </section>
  );
}
