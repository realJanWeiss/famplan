import { AlertDialog } from "@base-ui/react/alert-dialog";
import { useRef, type ReactNode } from "react";
import { Button, type ButtonVariant } from "./button";
import { FormError } from "./text";
import { useOverlayBack } from "./use-overlay-back";
import styles from "./confirmation-dialog.module.css";

export type ConfirmationDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  title: ReactNode;
  description: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel?: ReactNode;
  pendingLabel?: ReactNode;
  pending?: boolean;
  error?: ReactNode;
  children?: ReactNode;
  confirmVariant?: ButtonVariant;
};

export function ConfirmationDialog({
  open,
  onOpenChange,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  pendingLabel = "Working…",
  pending = false,
  error,
  children,
  confirmVariant = "danger",
}: ConfirmationDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useOverlayBack(open, () => {
    if (!pending) onOpenChange(false);
  });

  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(nextOpen, event) => {
        if (pending) {
          event.cancel();
          return;
        }
        onOpenChange(nextOpen);
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={styles.backdrop} />
        <AlertDialog.Viewport className={styles.viewport}>
          <AlertDialog.Popup className={styles.popup} initialFocus={cancelRef} aria-busy={pending}>
            <AlertDialog.Title className={styles.title}>{title}</AlertDialog.Title>
            <AlertDialog.Description className={styles.description}>
              {description}
            </AlertDialog.Description>
            {children}
            {error && <FormError>{error}</FormError>}
            <div className={styles.actions}>
              <AlertDialog.Close
                ref={cancelRef}
                disabled={pending}
                render={<Button variant="secondary" />}
              >
                {cancelLabel}
              </AlertDialog.Close>
              <Button type="button" variant={confirmVariant} disabled={pending} onClick={onConfirm}>
                {pending ? pendingLabel : confirmLabel}
              </Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
