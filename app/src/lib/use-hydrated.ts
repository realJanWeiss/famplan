import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** Keep server-rendered controls inert until their event handlers are attached. */
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
