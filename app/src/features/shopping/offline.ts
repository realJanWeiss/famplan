import type { ShoppingList } from "./service";
export const SHOPPING_OFFLINE_PREFIX = "famplan-shopping:";
const ACTIVE = `${SHOPPING_OFFLINE_PREFIX}active`;
export type CheckIntent = {
  itemId: number;
  listId: number;
  checked: boolean;
  revision: number;
  status: "pending" | "conflict" | "failed";
  message?: string;
};
export type ShoppingSnapshot = {
  userId: string;
  householdId: number;
  householdName: string;
  lists: ShoppingList[];
  selectedListId: number | null;
  savedAt: string;
  intents: Record<string, CheckIntent>;
};
export const shoppingOfflineKey = (userId: string, householdId: number) =>
  `${SHOPPING_OFFLINE_PREFIX}${encodeURIComponent(userId)}:${householdId}`;
const parsed = new Map<string, { raw: string | null; value: ShoppingSnapshot | null }>();
export function clearShoppingOfflineData() {
  parsed.clear();
  if (typeof window === "undefined") return;
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(SHOPPING_OFFLINE_PREFIX)) localStorage.removeItem(key);
  } catch {
    /* Storage can be disabled; signing out must still finish. */
  }
  window.dispatchEvent(new Event("shopping-offline-change"));
}
export function readShoppingSnapshot(key: string | null): ShoppingSnapshot | null {
  if (!key || typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (parsed.get(key)?.raw === raw) return parsed.get(key)!.value;
    const value: ShoppingSnapshot | null = JSON.parse(raw ?? "null");
    parsed.set(key, { raw, value });
    return value;
  } catch {
    return null;
  }
}
export function writeShoppingSnapshot(key: string, snapshot: ShoppingSnapshot) {
  localStorage.setItem(key, JSON.stringify(snapshot));
  localStorage.setItem(ACTIVE, key);
  window.dispatchEvent(new Event("shopping-offline-change"));
}
export function registerShoppingOfflineShell() {
  if ("serviceWorker" in navigator)
    void navigator.serviceWorker.register("/shopping-worker.js", { scope: "/" }).catch(() => {});
}
