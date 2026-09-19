import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { BottomSheet } from "../../components/ui/bottom-sheet";
import { useSession } from "../auth/use-session";
import { productsQueryOptions, unitsQueryOptions } from "../products/queries";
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
  const [draft, setDraft] = useState<ItemDraft | null>(null);
  const [productSearch, setProductSearch] = useState("");
  const [listsOpen, setListsOpen] = useState(false);
  const [listName, setListName] = useState("");
  const [editingListId, setEditingListId] = useState<number | null>(null);
  const [purchase, setPurchase] = useState<PurchaseDraft[] | null>(null);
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
  function selectList(id: number) {
    setSelectedListID(id);
    offline.selectList(id);
    setSearch("");
  }
  function openItem(item?: ShoppingListItem) {
    if (!activeList) return;
    setError("");
    setProductSearch("");
    setDraft(
      item
        ? {
            id: item.id,
            shopping_list_id: item.shopping_list_id,
            product_id: String(item.product_id),
            quantity_value: String(item.quantity_value),
            unit_code: item.unit_code,
            note: item.note ?? "",
          }
        : {
            shopping_list_id: activeList.id,
            product_id: "",
            quantity_value: "1",
            unit_code: "pcs",
            note: "",
          },
    );
  }
  async function createProduct() {
    const normalized = productSearch.trim().replace(/\s+/g, " ").toLocaleLowerCase();
    let product = products.find((p) => p.name.toLocaleLowerCase() === normalized);
    if (!product) {
      try {
        product = await addProduct({
          data: { name: productSearch, default_unit_code: draft?.unit_code ?? "pcs" },
        });
      } catch (e) {
        const fresh = await productQuery.refetch();
        product = fresh.data?.products.find((p) => p.name.toLocaleLowerCase() === normalized);
        if (!product) throw e;
      }
    }
    if (product)
      setDraft((d) =>
        d
          ? {
              ...d,
              product_id: String(product.id),
              unit_code: product.default_unit_code ?? d.unit_code,
            }
          : null,
      );
    await queryClient.invalidateQueries({ queryKey: ["products"] });
    setProductSearch("");
  }
  const feedback = error || offline.storageError;
  return (
    <section className={styles.content} aria-label="Shopping">
      <div className={styles.toolbar}>
        <div>
          <span className={styles.eyebrow}>Your shared list</span>
          <h2>{activeList?.name ?? "Shop"}</h2>
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            setError("");
            setListsOpen(true);
          }}
        >
          Lists
        </Button>
      </div>
      <div className={styles.toolbar}>
        <label className={styles.search}>
          <span className={styles.srOnly}>Search shopping items</span>
          <input
            type="search"
            placeholder="Find on this list…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <Button disabled={!canWrite || !activeList} onClick={() => openItem()}>
          Add item
        </Button>
      </div>
      <output className={styles.sync}>
        {!offline.online
          ? "Offline · saved list. Checks will sync when connected."
          : offline.pending
            ? `${offline.pending} check${offline.pending === 1 ? "" : "s"} waiting to sync or review`
            : "Checks synced"}
      </output>
      {feedback && !draft && !purchase && !listsOpen && (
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
                  {item.quantity_value} {item.unit_symbol}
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
            setPurchase(
              eligible.map((item) => ({
                item,
                selected: true,
                quantity: String(item.quantity_value),
                unit: item.unit_code,
                expiry: "",
                note: item.note ?? "",
              })),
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
                <strong>{r.productName}</strong> · {r.quantityValue} {r.unitCode}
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
                      setListName(list.name);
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
                        setListName("");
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
          <form
            className={styles.form}
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                const result = editingListId
                  ? await editShoppingList({
                      data: { shoppingListID: editingListId, name: listName },
                    })
                  : await addShoppingList({ data: { name: listName } });
                selectList(result.id);
                setListName("");
                setEditingListId(null);
              });
            }}
          >
            <label>
              {editingListId ? "New list name" : "Custom list name"}
              <input required value={listName} onChange={(e) => setListName(e.target.value)} />
            </label>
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
                    setListName("");
                  }}
                >
                  Cancel rename
                </Button>
              )}
            </div>
          </form>
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
        </div>
      </BottomSheet>
      <BottomSheet
        open={!!draft}
        onOpenChange={(open) => {
          if (!open) setDraft(null);
        }}
        title={draft?.id ? "Shopping item details" : "Add to your list"}
        description="Choose a product and the amount to buy."
      >
        {draft && (
          <form
            className={styles.form}
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                const input = {
                  shopping_list_id: draft.shopping_list_id,
                  product_id: Number(draft.product_id),
                  quantity_value: Number(draft.quantity_value),
                  unit_code: draft.unit_code,
                  note: draft.note.trim() || null,
                };
                if (draft.id)
                  await editShoppingListItem({ data: { shoppingListItemID: draft.id, ...input } });
                else await addShoppingListItem({ data: input });
                setDraft(null);
              });
            }}
          >
            <label>
              Find a product
              <input
                type="search"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search or create a product"
              />
            </label>
            <label>
              Product
              <select
                required
                value={draft.product_id}
                onChange={(e) => {
                  const product = products.find((p) => p.id === Number(e.target.value));
                  setDraft({
                    ...draft,
                    product_id: e.target.value,
                    unit_code: product?.default_unit_code ?? draft.unit_code,
                  });
                }}
              >
                <option value="">Choose product</option>
                {products
                  .filter(
                    (p) =>
                      (!p.archived_at || String(p.id) === draft.product_id) &&
                      (String(p.id) === draft.product_id ||
                        p.name.toLocaleLowerCase().includes(productSearch.toLocaleLowerCase())),
                  )
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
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
              <label>
                Quantity
                <input
                  required
                  type="number"
                  min="0"
                  step="any"
                  value={draft.quantity_value}
                  onChange={(e) => setDraft({ ...draft, quantity_value: e.target.value })}
                />
              </label>
              <label>
                Unit
                <select
                  required
                  value={draft.unit_code}
                  onChange={(e) => setDraft({ ...draft, unit_code: e.target.value })}
                >
                  {units.map((u) => (
                    <option key={u.code} value={u.code}>
                      {u.name} ({u.symbol})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Shopping list
              <select
                value={draft.shopping_list_id}
                onChange={(e) => setDraft({ ...draft, shopping_list_id: Number(e.target.value) })}
              >
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Note
              <input
                value={draft.note}
                onChange={(e) => setDraft({ ...draft, note: e.target.value })}
              />
            </label>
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
              <Button type="button" variant="secondary" onClick={() => setDraft(null)}>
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
                      setDraft(null);
                    })
                  }
                >
                  Remove item
                </Button>
              )}
            </div>
          </form>
        )}
      </BottomSheet>
      <BottomSheet
        open={!!purchase}
        onOpenChange={(open) => {
          if (!open) setPurchase(null);
        }}
        title="Put away your shopping"
        description="Review the actual amount bought. Changing units does not convert the list amount."
      >
        {purchase && (
          <form
            className={styles.form}
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await putAwayShopping({
                  data: {
                    items: purchase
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
                setPurchase(null);
              });
            }}
          >
            {purchase.map((p, index) => {
              const change = (patch: Partial<PurchaseDraft>) =>
                setPurchase(purchase.map((old, i) => (i === index ? { ...old, ...patch } : old)));
              return (
                <fieldset key={p.item.id} className={styles.purchase}>
                  <legend>
                    <label className={styles.purchaseLabel}>
                      <input
                        type="checkbox"
                        checked={p.selected}
                        onChange={(e) => change({ selected: e.target.checked })}
                      />
                      {p.item.product_name}
                    </label>
                  </legend>
                  <p>
                    On list: {p.item.quantity_value} {p.item.unit_symbol}
                  </p>
                  <div className={styles.twoColumns}>
                    <label>
                      Actually bought
                      <input
                        required={p.selected}
                        disabled={!p.selected}
                        type="number"
                        min="0"
                        step="any"
                        value={p.quantity}
                        onChange={(e) => change({ quantity: e.target.value })}
                      />
                    </label>
                    <label>
                      Bought unit
                      <select
                        disabled={!p.selected}
                        value={p.unit}
                        onChange={(e) => change({ unit: e.target.value, quantity: "" })}
                      >
                        {units.map((u) => (
                          <option key={u.code} value={u.code}>
                            {u.name} ({u.symbol})
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label>
                    Expiry (optional)
                    <input
                      disabled={!p.selected}
                      type="date"
                      value={p.expiry}
                      onChange={(e) => change({ expiry: e.target.value })}
                    />
                  </label>
                  <label>
                    Inventory note
                    <input
                      disabled={!p.selected}
                      value={p.note}
                      onChange={(e) => change({ note: e.target.value })}
                    />
                  </label>
                </fieldset>
              );
            })}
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
              <Button type="button" variant="secondary" onClick={() => setPurchase(null)}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </BottomSheet>
    </section>
  );
}
