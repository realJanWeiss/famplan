import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ShoppingList, ShoppingListItem } from "./service";
import { checkShoppingListItemByID, getShoppingListItemByID } from "./server";
import {
  readShoppingSnapshot as read,
  registerShoppingOfflineShell,
  shoppingOfflineKey,
  writeShoppingSnapshot,
  type ShoppingSnapshot,
} from "./offline";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("shopping-offline-change", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("shopping-offline-change", callback);
  };
}
function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}
function replaceItem(lists: ShoppingList[], item: ShoppingListItem) {
  return lists.map((list) => ({
    ...list,
    items: list.items.map((row) => (row.id === item.id ? item : row)),
  }));
}
export function useOfflineChecks(
  userId: string | undefined,
  householdId: number | undefined,
  householdName: string,
  downloaded: ShoppingList[] | undefined,
) {
  const key = userId && householdId ? shoppingOfflineKey(userId, householdId) : null;
  const snapshot = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const [storageError, setStorageError] = useState("");
  const syncing = useRef(false);
  const currentKey = useRef(key);
  useEffect(() => {
    currentKey.current = key;
  }, [key]);
  useEffect(registerShoppingOfflineShell, []);
  useEffect(() => {
    if (!key || !userId || !householdId || !downloaded) return;
    const existing = read(key);
    try {
      writeShoppingSnapshot(key, {
        userId,
        householdId,
        householdName,
        lists: downloaded,
        selectedListId: existing?.selectedListId ?? null,
        savedAt: new Date().toISOString(),
        intents: existing?.intents ?? {},
      });
    } catch {
      /* Checking reports unavailable storage inline. */
    }
  }, [key, downloaded, userId, householdId, householdName]);
  useEffect(() => {
    if (
      !online ||
      !key ||
      !snapshot ||
      syncing.current ||
      snapshot.userId !== userId ||
      snapshot.householdId !== householdId
    )
      return;
    const intent = Object.values(snapshot.intents).find((i) => i.status === "pending");
    if (!intent) return;
    syncing.current = true;
    void (async () => {
      try {
        const result = await checkShoppingListItemByID({
          data: {
            shoppingListItemID: intent.itemId,
            checked: intent.checked,
            inventory: null,
            expected_revision: intent.revision,
            expected_user_id: userId,
            expected_household_id: householdId,
            expected_list_id: intent.listId,
          },
        });
        const latest = currentKey.current === key ? read(key) : null;
        if (!latest) return;
        const intents = { ...latest.intents };
        if (intents[intent.itemId]?.checked === intent.checked) delete intents[intent.itemId];
        else if (intents[intent.itemId])
          intents[intent.itemId] = { ...intents[intent.itemId], revision: result.item.revision };
        syncing.current = false;
        writeShoppingSnapshot(key, {
          ...latest,
          lists: replaceItem(latest.lists, result.item),
          intents,
        });
      } catch (error) {
        if (currentKey.current !== key || !read(key) || !navigator.onLine) return;
        let serverItem: ShoppingListItem | null = null;
        try {
          serverItem = await getShoppingListItemByID({
            data: { shoppingListItemID: intent.itemId },
          });
        } catch {}
        const latest = currentKey.current === key ? read(key) : null;
        if (!latest?.intents[intent.itemId]) return;
        const message = error instanceof Error ? error.message : "Check could not sync";
        syncing.current = false;
        writeShoppingSnapshot(key, {
          ...latest,
          lists: serverItem ? replaceItem(latest.lists, serverItem) : latest.lists,
          intents: {
            ...latest.intents,
            [intent.itemId]: {
              ...latest.intents[intent.itemId],
              status: serverItem ? "conflict" : "failed",
              message,
            },
          },
        });
      } finally {
        syncing.current = false;
      }
    })();
  }, [snapshot, online, key, userId, householdId]);
  const scoped =
    snapshot && snapshot.userId === userId && snapshot.householdId === householdId
      ? snapshot
      : null;
  function save(next: ShoppingSnapshot) {
    if (!key) return;
    try {
      writeShoppingSnapshot(key, next);
      setStorageError("");
    } catch {
      setStorageError(
        "Device storage is unavailable. Checks cannot be saved safely; free storage or change browser settings.",
      );
    }
  }
  return {
    online,
    storageError,
    snapshot: scoped,
    lists: scoped?.lists ?? downloaded ?? [],
    pending: Object.keys(scoped?.intents ?? {}).length,
    selectList(id: number) {
      if (scoped) save({ ...scoped, selectedListId: id });
    },
    check(item: ShoppingListItem, checked: boolean) {
      if (!scoped) {
        setStorageError("Device storage is unavailable. Checks cannot be saved safely.");
        return;
      }
      const old = scoped.intents[item.id];
      save({
        ...scoped,
        intents: {
          ...scoped.intents,
          [item.id]: {
            itemId: item.id,
            listId: item.shopping_list_id,
            checked,
            revision: old?.status === "pending" ? old.revision : item.revision,
            status: "pending",
          },
        },
      });
    },
    discard(itemId: number) {
      if (scoped) {
        const intents = { ...scoped.intents };
        delete intents[itemId];
        save({ ...scoped, intents });
      }
    },
  };
}
