import { Dialog } from "@base-ui/react/dialog";
import { useBlocker } from "@tanstack/react-router";
import { useEffect, useId, useSyncExternalStore, type ReactNode } from "react";
import styles from "./bottom-sheet.module.css";

const openSheetStack: string[] = [];

function subscribeViewport(callback: () => void) {
  const viewport = window.visualViewport;
  viewport?.addEventListener("resize", callback);
  viewport?.addEventListener("scroll", callback);
  return () => {
    viewport?.removeEventListener("resize", callback);
    viewport?.removeEventListener("scroll", callback);
  };
}
function viewportSnapshot() {
  const viewport = window.visualViewport;
  return viewport ? `${viewport.height}:${viewport.offsetTop}` : null;
}

export type BottomSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
};

export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
}: BottomSheetProps) {
  const stackID = useId();
  const viewport = useSyncExternalStore(subscribeViewport, viewportSnapshot, () => null);
  const [viewportHeight, viewportTop] = viewport?.split(":").map(Number) ?? [];

  useEffect(() => {
    if (!open) return;
    openSheetStack.push(stackID);
    return () => {
      const index = openSheetStack.lastIndexOf(stackID);
      if (index >= 0) openSheetStack.splice(index, 1);
    };
  }, [open, stackID]);

  useBlocker({
    disabled: !open,
    enableBeforeUnload: false,
    shouldBlockFn: ({ action }) => {
      if (action !== "BACK" || openSheetStack.at(-1) !== stackID) return false;
      onOpenChange(false);
      return true;
    },
  });

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Viewport
          className={styles.viewport}
          style={
            viewport ? { height: viewportHeight, top: viewportTop, bottom: "auto" } : undefined
          }
        >
          <Dialog.Popup className={styles.popup}>
            <div className={styles.handle} aria-hidden="true" />
            <header className={styles.header}>
              <div>
                <Dialog.Title className={styles.title}>{title}</Dialog.Title>
                {description && (
                  <Dialog.Description className={styles.description}>
                    {description}
                  </Dialog.Description>
                )}
              </div>
              <Dialog.Close className={styles.close} aria-label="Close sheet">
                <span aria-hidden="true">×</span>
              </Dialog.Close>
            </header>
            <div className={styles.content}>{children}</div>
            {footer && <footer className={styles.footer}>{footer}</footer>}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
