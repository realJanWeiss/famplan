import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { useEffect, useState } from "react";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Form } from "../../components/ui/form";
import { OptionField } from "../../components/ui/option-field";
import { Panel } from "../../components/ui/panel";
import { SectionHeading } from "../../components/ui/section-heading";
import { FormError } from "../../components/ui/text";
import { useSession } from "../auth/use-session";
import { productsQueryOptions, unitsQueryOptions } from "../products/queries";
import {
  addShoppingList,
  addShoppingListItem,
  checkShoppingListItemByID,
  editShoppingList,
  editShoppingListItem,
  removeShoppingList,
  removeShoppingListItem,
} from "./server";
import { shoppingListsQueryOptions } from "./queries";
import type { ShoppingList, ShoppingListItem } from "./service";
import styles from "./shopping.module.css";

type ListFormValues = {
  name: string;
};

type ItemFormValues = {
  shoppingListID: string;
  productID: string;
  quantityValue: string;
  unitCode: string;
  note: string;
};

function emptyItemForm(listID: number | null): ItemFormValues {
  return {
    shoppingListID: listID ? String(listID) : "",
    productID: "",
    quantityValue: "1",
    unitCode: "",
    note: "",
  };
}

function itemFormValues(item: ShoppingListItem): ItemFormValues {
  return {
    shoppingListID: String(item.shopping_list_id),
    productID: String(item.product_id),
    quantityValue: String(item.quantity_value),
    unitCode: item.unit_code,
    note: item.note ?? "",
  };
}

function itemInput(values: ItemFormValues) {
  return {
    shopping_list_id: Number(values.shoppingListID),
    product_id: Number(values.productID),
    quantity_value: Number(values.quantityValue),
    unit_code: values.unitCode,
    note: values.note.trim() || null,
  };
}

export function ShoppingPanel() {
  const queryClient = useQueryClient();
  const session = useSession();
  const householdID = session.household?.id;
  const [selectedListID, setSelectedListID] = useState<number | null>(null);
  const [editingListID, setEditingListID] = useState<number | null>(null);
  const [editingItemID, setEditingItemID] = useState<number | null>(null);
  const shoppingQuery = useQuery(shoppingListsQueryOptions(householdID));
  const productsQuery = useQuery(productsQueryOptions(true, householdID));
  const unitsQuery = useQuery(unitsQueryOptions);

  const lists = shoppingQuery.data?.lists ?? [];
  const activeList = lists.find((list) => list.id === selectedListID) ?? lists[0] ?? null;
  const products = productsQuery.data?.products ?? [];
  const units = unitsQuery.data?.units ?? [];

  const listForm = useForm({
    defaultValues: { name: "" },
    onSubmit: ({ value }) => listMutation.mutateAsync(value),
  });
  const itemForm = useForm({
    defaultValues: emptyItemForm(null),
    onSubmit: ({ value }) => itemMutation.mutateAsync(value),
  });

  const listMutation = useMutation({
    mutationFn: (values: ListFormValues) =>
      editingListID === null
        ? addShoppingList({ data: values })
        : editShoppingList({ data: { shoppingListID: editingListID, ...values } }),
    onSuccess: (list) => {
      setSelectedListID(list.id);
      resetListForm();
      void queryClient.invalidateQueries({ queryKey: ["shopping-lists"] });
    },
  });
  const itemMutation = useMutation({
    mutationFn: (values: ItemFormValues) => {
      const input = itemInput(values);
      return editingItemID === null
        ? addShoppingListItem({ data: input })
        : editShoppingListItem({ data: { shoppingListItemID: editingItemID, ...input } });
    },
    onSuccess: () => {
      resetItemForm(activeList?.id ?? null);
      void queryClient.invalidateQueries({ queryKey: ["shopping-lists"] });
    },
  });
  const deleteListMutation = useMutation({
    mutationFn: (listID: number) => removeShoppingList({ data: { shoppingListID: listID } }),
    onSuccess: (_data, listID) => {
      if (selectedListID === listID) setSelectedListID(null);
      if (editingListID === listID) resetListForm();
      void queryClient.invalidateQueries({ queryKey: ["shopping-lists"] });
    },
  });
  const deleteItemMutation = useMutation({
    mutationFn: (itemID: number) =>
      removeShoppingListItem({ data: { shoppingListItemID: itemID } }),
    onSuccess: (_data, itemID) => {
      if (editingItemID === itemID) resetItemForm(activeList?.id ?? null);
      void queryClient.invalidateQueries({ queryKey: ["shopping-lists"] });
    },
  });
  const checkMutation = useMutation({
    mutationFn: (input: {
      itemID: number;
      checked: boolean;
      inventory: {
        quantity_value: number;
        unit_code: string;
        expiration_date: string | null;
        note: string | null;
      } | null;
    }) =>
      checkShoppingListItemByID({
        data: {
          shoppingListItemID: input.itemID,
          checked: input.checked,
          inventory: input.inventory,
        },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["shopping-lists"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory"] });
    },
  });

  useEffect(() => {
    if (activeList && selectedListID !== activeList.id) {
      setSelectedListID(activeList.id);
    }
  }, [activeList, selectedListID]);

  useEffect(() => {
    if (activeList && editingItemID === null) {
      itemForm.setFieldValue("shoppingListID", String(activeList.id));
    }
  }, [activeList, editingItemID, itemForm]);

  function resetListForm() {
    setEditingListID(null);
    listForm.reset();
  }

  function resetItemForm(listID: number | null) {
    setEditingItemID(null);
    itemForm.reset(emptyItemForm(listID));
  }

  function selectList(listID: number) {
    setSelectedListID(listID);
    if (editingItemID === null) itemForm.setFieldValue("shoppingListID", String(listID));
  }

  function editList(list: ShoppingList) {
    if (list.system_key) return;
    setEditingListID(list.id);
    listForm.reset({ name: list.name });
  }

  function editItem(item: ShoppingListItem) {
    setEditingItemID(item.id);
    const values = itemFormValues(item);
    itemForm.setFieldValue("shoppingListID", values.shoppingListID);
    itemForm.setFieldValue("productID", values.productID);
    itemForm.setFieldValue("quantityValue", values.quantityValue);
    itemForm.setFieldValue("unitCode", values.unitCode);
    itemForm.setFieldValue("note", values.note);
  }

  function checkItem(item: ShoppingListItem) {
    checkMutation.mutate({ itemID: item.id, checked: true, inventory: null });
  }

  function checkAndAddToInventory(item: ShoppingListItem) {
    checkMutation.mutate({
      itemID: item.id,
      checked: true,
      inventory: {
        quantity_value: item.quantity_value,
        unit_code: item.unit_code,
        expiration_date: null,
        note: item.note,
      },
    });
  }

  function uncheckItem(item: ShoppingListItem) {
    checkMutation.mutate({ itemID: item.id, checked: false, inventory: null });
  }

  const items = activeList?.items ?? [];
  const error =
    listMutation.error ??
    itemMutation.error ??
    deleteListMutation.error ??
    deleteItemMutation.error ??
    checkMutation.error;
  const canEdit = lists.length > 0 && products.length > 0 && units.length > 0;

  return (
    <div className={styles.workspace}>
      <Panel variant="solid" aria-labelledby="shopping-lists-heading">
        <div className={styles.listPanel}>
          <SectionHeading
            eyebrow="Make the next shop lighter"
            title="Shopping lists"
            titleId="shopping-lists-heading"
            aside={`${lists.length} ${lists.length === 1 ? "list" : "lists"}`}
          />
          {shoppingQuery.isError ? (
            <p className={styles.empty} role="alert">
              Could not load shopping lists. Please try again.
            </p>
          ) : shoppingQuery.isLoading ? (
            <p className={styles.empty}>Loading shopping lists…</p>
          ) : (
            <>
              <div className={styles.listChooser} role="tablist" aria-label="Shopping lists">
                {lists.map((list) => (
                  <Button
                    className={`${styles.listTab} ${activeList?.id === list.id ? styles.activeListTab : ""}`}
                    key={list.id}
                    type="button"
                    variant="secondary"
                    role="tab"
                    aria-selected={activeList?.id === list.id}
                    onClick={() => selectList(list.id)}
                  >
                    {list.name}
                    <span className={styles.listTabCount}>{list.items.length}</span>
                  </Button>
                ))}
              </div>
              <Form formApi={listForm} className={styles.listEditor}>
                <listForm.Field name="name">
                  {(field) => (
                    <Field.Root>
                      <Field.Label>
                        {editingListID === null ? "New list name" : "List name"}
                      </Field.Label>
                      <Field.Control
                        value={field.state.value}
                        onValueChange={field.handleChange}
                        onBlur={field.handleBlur}
                        placeholder="e.g. Birthday weekend"
                        required
                      />
                    </Field.Root>
                  )}
                </listForm.Field>
                <div className={styles.listEditorActions}>
                  <Button type="submit" disabled={listMutation.isPending}>
                    {listMutation.isPending
                      ? "Saving…"
                      : editingListID === null
                        ? "Add list"
                        : "Save list"}
                  </Button>
                  {editingListID !== null && (
                    <Button type="button" variant="secondary" onClick={resetListForm}>
                      Cancel
                    </Button>
                  )}
                </div>
              </Form>
              {activeList && (
                <div className={styles.listEditorActions}>
                  {!activeList.system_key && (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        aria-label={`Edit ${activeList.name} list`}
                        onClick={() => editList(activeList)}
                      >
                        Edit {activeList.name}
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        aria-label={`Delete ${activeList.name} list`}
                        disabled={deleteListMutation.isPending}
                        onClick={() => deleteListMutation.mutate(activeList.id)}
                      >
                        Delete list
                      </Button>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </Panel>

      <Panel variant="solid" aria-labelledby="shopping-item-editor-heading">
        <SectionHeading
          eyebrow={activeList?.name ?? "Your household"}
          title={editingItemID === null ? "Add shopping item" : "Edit shopping item"}
          titleId="shopping-item-editor-heading"
          aside="Keep quantities ready for the next shop."
        />
        <Form formApi={itemForm} className={styles.form}>
          <itemForm.Field name="shoppingListID">
            {(field) => (
              <Field.Root className={styles.listField}>
                <Field.Label>Shopping list</Field.Label>
                <OptionField
                  options={lists.map((list) => ({ value: String(list.id), label: list.name }))}
                  value={field.state.value}
                  onValueChange={(value) => {
                    field.handleChange(value ?? "");
                    if (value) setSelectedListID(Number(value));
                  }}
                  onBlur={field.handleBlur}
                  placeholder={lists.length ? "Choose a list" : "Add a list first"}
                  disabled={lists.length === 0}
                  required
                />
              </Field.Root>
            )}
          </itemForm.Field>
          <itemForm.Field name="productID">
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
                      itemForm.setFieldValue("unitCode", product.default_unit_code);
                    }
                  }}
                  onBlur={field.handleBlur}
                  aria-label="Product"
                  placeholder={products.length ? "Choose a product" : "Add a product first"}
                  searchPlaceholder="Search products…"
                  emptyMessage="No products found."
                  searchable
                  disabled={products.length === 0}
                  required
                />
              </Field.Root>
            )}
          </itemForm.Field>
          <itemForm.Field name="quantityValue">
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
          </itemForm.Field>
          <itemForm.Field name="unitCode">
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
                  disabled={units.length === 0}
                  required
                />
              </Field.Root>
            )}
          </itemForm.Field>
          <itemForm.Field name="note">
            {(field) => (
              <Field.Root className={styles.noteField}>
                <Field.Label>Note</Field.Label>
                <Field.Control
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  placeholder="e.g. choose the ripe ones"
                />
              </Field.Root>
            )}
          </itemForm.Field>
          {error instanceof Error && (
            <FormError className={styles.formError}>{error.message}</FormError>
          )}
          <div className={styles.formActions}>
            <Button type="submit" disabled={itemMutation.isPending || !canEdit}>
              {itemMutation.isPending
                ? "Saving…"
                : editingItemID === null
                  ? "Add item"
                  : "Save changes"}
            </Button>
            {editingItemID !== null && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => resetItemForm(activeList?.id ?? null)}
              >
                Cancel
              </Button>
            )}
          </div>
        </Form>
      </Panel>

      <Panel variant="solid" aria-labelledby="shopping-items-heading">
        <SectionHeading
          eyebrow="Shared with your household"
          title={activeList?.name ?? "Shopping items"}
          titleId="shopping-items-heading"
          aside={`${items.length} ${items.length === 1 ? "item" : "items"}`}
        />
        {activeList === null ? (
          <p className={styles.empty}>No shopping lists yet. Add the first custom list above.</p>
        ) : items.length === 0 ? (
          <p className={styles.empty}>Nothing on this list yet. Add the first item above.</p>
        ) : (
          <ul className={styles.itemList}>
            {items.map((item) => (
              <li
                className={`${styles.row} ${item.checked_at ? styles.checked : ""}`}
                key={item.id}
              >
                <label className={styles.checkBox}>
                  <input
                    type="checkbox"
                    checked={item.checked_at !== null}
                    aria-label={`${item.checked_at ? "Uncheck" : "Check"} ${item.product_name}`}
                    disabled={checkMutation.isPending}
                    onChange={() => (item.checked_at ? uncheckItem(item) : checkItem(item))}
                  />
                  <span aria-hidden="true">{item.checked_at ? "✓" : ""}</span>
                </label>
                <div className={styles.rowCopy}>
                  <strong>{item.product_name}</strong>
                  <span className={styles.rowMeta}>
                    <span>
                      {item.quantity_value} {item.unit_symbol}
                    </span>
                    {item.checked_at && <span className={styles.checkedBadge}>Checked</span>}
                    {item.note && <span className={styles.rowNote}>{item.note}</span>}
                  </span>
                </div>
                <div className={styles.rowActions}>
                  {item.checked_at ? (
                    <Button
                      type="button"
                      variant="secondary"
                      aria-label={`Uncheck ${item.product_name}`}
                      disabled={checkMutation.isPending}
                      onClick={() => uncheckItem(item)}
                    >
                      Uncheck
                    </Button>
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        aria-label={`Check ${item.product_name}`}
                        disabled={checkMutation.isPending}
                        onClick={() => checkItem(item)}
                      >
                        Check
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        aria-label={`Check and add ${item.product_name} to inventory`}
                        disabled={checkMutation.isPending}
                        onClick={() => checkAndAddToInventory(item)}
                      >
                        Check + inventory
                      </Button>
                    </>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label={`Edit ${item.product_name}`}
                    onClick={() => editItem(item)}
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    aria-label={`Remove ${item.product_name}`}
                    disabled={deleteItemMutation.isPending}
                    onClick={() => deleteItemMutation.mutate(item.id)}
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
