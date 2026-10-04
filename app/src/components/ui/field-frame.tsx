import { forwardRef, type ReactNode } from "react";
import { Field, type FieldRootProps } from "./field";

export type FieldFrameProps = Omit<FieldRootProps, "children"> & {
  label: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
};

/** Common field layout; children provide the control and its behavior. */
export const FieldFrame = forwardRef<HTMLDivElement, FieldFrameProps>(function FieldFrame(
  { label, description = null, error = null, children, ...props },
  ref,
) {
  return (
    <Field.Root ref={ref} {...props}>
      <Field.Label>{label}</Field.Label>
      {children}
      {description !== null && <Field.Description>{description}</Field.Description>}
      {error !== null && <Field.Error>{error}</Field.Error>}
    </Field.Root>
  );
});
