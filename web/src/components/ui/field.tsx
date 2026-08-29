import { Field as BaseField } from "@base-ui/react/field";
import type {
  FieldControlProps as BaseFieldControlProps,
  FieldControlState,
  FieldDescriptionProps as BaseFieldDescriptionProps,
  FieldDescriptionState,
  FieldErrorProps as BaseFieldErrorProps,
  FieldErrorState,
  FieldItemProps as BaseFieldItemProps,
  FieldItemState,
  FieldLabelProps as BaseFieldLabelProps,
  FieldLabelState,
  FieldRootProps as BaseFieldRootProps,
  FieldRootState,
} from "@base-ui/react/field";
import { forwardRef } from "react";
import styles from "./field.module.css";

export type FieldVariant = "default" | "inline";

export type FieldRootProps = BaseFieldRootProps & {
  variant?: FieldVariant;
};

export type FieldProps = FieldRootProps;
export type FieldLabelProps = BaseFieldLabelProps;
export type FieldControlProps = BaseFieldControlProps;
export type FieldDescriptionProps = BaseFieldDescriptionProps;
export type FieldErrorProps = BaseFieldErrorProps;
export type FieldItemProps = BaseFieldItemProps;

type StateClassName<State> = string | ((state: State) => string | undefined) | undefined;

function getClassName<State>(baseClassName: string, className: StateClassName<State>) {
  if (typeof className === "function") {
    return (state: State) => [baseClassName, className(state)].filter(Boolean).join(" ");
  }

  return [baseClassName, className].filter(Boolean).join(" ");
}

const variantClassNames: Record<FieldVariant, string | undefined> = {
  default: undefined,
  inline: styles.inline,
};

export const FieldRoot = forwardRef<HTMLDivElement, FieldRootProps>(function FieldRoot(
  { variant = "default", className, ...props },
  ref,
) {
  const baseClassName = [styles.field, variantClassNames[variant]].filter(Boolean).join(" ");

  return <BaseField.Root ref={ref} className={getClassName(baseClassName, className)} {...props} />;
});

export const FieldLabel = forwardRef<HTMLElement, FieldLabelProps>(function FieldLabel(
  { className, ...props },
  ref,
) {
  return <BaseField.Label ref={ref} className={getClassName(styles.label, className)} {...props} />;
});

export const FieldControl = forwardRef<HTMLElement, FieldControlProps>(function FieldControl(
  { className, ...props },
  ref,
) {
  return (
    <BaseField.Control ref={ref} className={getClassName(styles.control, className)} {...props} />
  );
});

export const FieldDescription = forwardRef<HTMLParagraphElement, FieldDescriptionProps>(
  function FieldDescription({ className, ...props }, ref) {
    return (
      <BaseField.Description
        ref={ref}
        className={getClassName(styles.description, className)}
        {...props}
      />
    );
  },
);

export const FieldError = forwardRef<HTMLDivElement, FieldErrorProps>(function FieldError(
  { className, ...props },
  ref,
) {
  return <BaseField.Error ref={ref} className={getClassName(styles.error, className)} {...props} />;
});

export const FieldItem = forwardRef<HTMLDivElement, FieldItemProps>(function FieldItem(
  { className, ...props },
  ref,
) {
  return <BaseField.Item ref={ref} className={getClassName(styles.item, className)} {...props} />;
});

// oxlint-disable-next-line react/only-export-components
export const Field = Object.assign(FieldRoot, {
  Root: FieldRoot,
  Label: FieldLabel,
  Control: FieldControl,
  Description: FieldDescription,
  Error: FieldError,
  Item: FieldItem,
  Validity: BaseField.Validity,
});

export type {
  FieldControlState,
  FieldDescriptionState,
  FieldErrorState,
  FieldItemState,
  FieldLabelState,
  FieldRootState,
};
