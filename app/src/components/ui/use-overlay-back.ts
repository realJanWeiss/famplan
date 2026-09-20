import { useBlocker } from "@tanstack/react-router";
import { useEffect, useId } from "react";

const openOverlays: string[] = [];

/** Browser Back dismisses only the topmost sheet or confirmation. */
export function useOverlayBack(open: boolean, onClose: () => void) {
  const id = useId();

  useEffect(() => {
    if (!open) return;
    openOverlays.push(id);
    return () => {
      const index = openOverlays.lastIndexOf(id);
      if (index >= 0) openOverlays.splice(index, 1);
    };
  }, [open, id]);

  useBlocker({
    disabled: !open,
    enableBeforeUnload: false,
    shouldBlockFn: ({ action }) => {
      if (action !== "BACK" || openOverlays.at(-1) !== id) return false;
      onClose();
      return true;
    },
  });
}
