import { Field as BaseField } from "@base-ui/react/field";
import { forwardRef, type ComponentPropsWithoutRef } from "react";
import styles from "./field.module.css";

export type FieldVariant = "default" | "inline";

type BaseFieldRootProps = ComponentPropsWithoutRef<typeof BaseField.Root>;

export type FieldRootProps = BaseFieldRootProps & {
  variant?: FieldVariant;
};
export type FieldProps = FieldRootProps;
export type FieldLabelProps = ComponentPropsWithoutRef<typeof BaseField.Label>;
export type FieldDescriptionProps = ComponentPropsWithoutRef<typeof BaseField.Description>;
export type FieldErrorProps = ComponentPropsWithoutRef<typeof BaseField.Error>;
export type FieldItemProps = ComponentPropsWithoutRef<typeof BaseField.Item>;
export type FieldControlProps = ComponentPropsWithoutRef<typeof BaseField.Control>;

const variantClassNames: Record<FieldVariant, string | undefined> = {
  default: undefined,
  inline: styles.inline,
};

function classNames(...values: Array<string | undefined>) {
  return values.filter(Boolean).join(" ");
}

function styledClassName<State>(
  baseClassName: string,
  className: string | ((state: State) => string | undefined) | undefined,
) {
  return typeof className === "function"
    ? (state: State) => classNames(baseClassName, className(state))
    : classNames(baseClassName, className);
}

export const FieldRoot = forwardRef<HTMLDivElement, FieldRootProps>(function FieldRoot(
  { variant = "default", className, ...props },
  ref,
) {
  return (
    <BaseField.Root
      ref={ref}
      className={styledClassName(classNames(styles.field, variantClassNames[variant]), className)}
      {...props}
    />
  );
});

export const FieldLabel = forwardRef<HTMLElement, FieldLabelProps>(function FieldLabel(
  { className, ...props },
  ref,
) {
  return (
    <BaseField.Label ref={ref} className={styledClassName(styles.label, className)} {...props} />
  );
});

export const FieldControl = forwardRef<HTMLElement, FieldControlProps>(function FieldControl(
  { className, ...props },
  ref,
) {
  return (
    <BaseField.Control
      ref={ref}
      className={styledClassName(styles.control, className)}
      {...props}
    />
  );
});

export const FieldDescription = forwardRef<HTMLParagraphElement, FieldDescriptionProps>(
  function FieldDescription({ className, ...props }, ref) {
    return (
      <BaseField.Description
        ref={ref}
        className={styledClassName(styles.description, className)}
        {...props}
      />
    );
  },
);

export const FieldError = forwardRef<HTMLDivElement, FieldErrorProps>(function FieldError(
  { className, ...props },
  ref,
) {
  return (
    <BaseField.Error ref={ref} className={styledClassName(styles.error, className)} {...props} />
  );
});

export const FieldItem = forwardRef<HTMLDivElement, FieldItemProps>(function FieldItem(
  { className, ...props },
  ref,
) {
  return (
    <BaseField.Item ref={ref} className={styledClassName(styles.item, className)} {...props} />
  );
});

export const Field = Object.assign(FieldRoot, {
  Root: FieldRoot,
  Label: FieldLabel,
  Control: FieldControl,
  Description: FieldDescription,
  Error: FieldError,
  Item: FieldItem,
});
