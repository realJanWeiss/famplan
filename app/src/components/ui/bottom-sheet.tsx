import { Drawer } from "@base-ui/react/drawer";
import { useBlocker } from "@tanstack/react-router";
import { useEffect, useId, type ReactNode } from "react";
import styles from "./bottom-sheet.module.css";

const openSheetStack: string[] = [];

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
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal>
          <Drawer.Backdrop className={styles.backdrop} />
          <Drawer.Viewport className={styles.viewport}>
            <Drawer.Popup className={styles.popup}>
              <div className={styles.handle} aria-hidden="true" />
              <header className={styles.header}>
                <div>
                  <Drawer.Title className={styles.title}>{title}</Drawer.Title>
                  {description && (
                    <Drawer.Description className={styles.description}>
                      {description}
                    </Drawer.Description>
                  )}
                </div>
                <Drawer.Close className={styles.close} aria-label="Close sheet">
                  <span aria-hidden="true">×</span>
                </Drawer.Close>
              </header>
              <Drawer.Content className={styles.content}>{children}</Drawer.Content>
              {footer && <footer className={styles.footer}>{footer}</footer>}
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.VirtualKeyboardProvider>
    </Drawer.Root>
  );
}
