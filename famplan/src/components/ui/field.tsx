import {
  createContext,
  cloneElement,
  forwardRef,
  useContext,
  useId,
  type ChangeEvent,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type LabelHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import styles from "./field.module.css";

export type FieldVariant = "default" | "inline";

type FieldControlElement = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

export type FieldRootProps = HTMLAttributes<HTMLDivElement> & {
  variant?: FieldVariant;
};

export type FieldProps = FieldRootProps;
export type FieldLabelProps = LabelHTMLAttributes<HTMLLabelElement>;
export type FieldDescriptionProps = HTMLAttributes<HTMLParagraphElement>;
export type FieldErrorProps = HTMLAttributes<HTMLDivElement>;
export type FieldItemProps = HTMLAttributes<HTMLDivElement>;
type NativeControlProps = Omit<
  InputHTMLAttributes<HTMLInputElement> &
    SelectHTMLAttributes<HTMLSelectElement> &
    TextareaHTMLAttributes<HTMLTextAreaElement>,
  "className" | "defaultValue" | "onChange" | "value"
>;
export type FieldControlProps = NativeControlProps & {
  className?: string;
  children?: ReactNode;
  render?: ReactElement;
  id?: string;
  value?: string | number;
  defaultValue?: string | number;
  onValueChange?: (value: string) => void;
  onChange?: (event: ChangeEvent<FieldControlElement>) => void;
};

type FieldContextValue = { id: string };
const FieldContext = createContext<FieldContextValue | null>(null);

const variantClassNames: Record<FieldVariant, string | undefined> = {
  default: undefined,
  inline: styles.inline,
};

export const FieldRoot = forwardRef<HTMLDivElement, FieldRootProps>(function FieldRoot(
  { variant = "default", className, ...props },
  ref,
) {
  const baseClassName = [styles.field, variantClassNames[variant]].filter(Boolean).join(" ");
  const id = useId();

  return (
    <FieldContext.Provider value={{ id }}>
      <div ref={ref} className={[baseClassName, className].filter(Boolean).join(" ")} {...props} />
    </FieldContext.Provider>
  );
});

export const FieldLabel = forwardRef<HTMLLabelElement, FieldLabelProps>(function FieldLabel(
  { className, ...props },
  ref,
) {
  const context = useContext(FieldContext);
  return (
    <label
      ref={ref}
      className={[styles.label, className].filter(Boolean).join(" ")}
      htmlFor={context?.id}
      {...props}
    />
  );
});

export const FieldControl = forwardRef<HTMLElement, FieldControlProps>(function FieldControl(
  { className, render, onValueChange, onChange, children, id, ...nativeProps },
  ref,
) {
  const context = useContext(FieldContext);
  const controlID = id ?? context?.id;
  const handleChange = (event: ChangeEvent<FieldControlElement>) => {
    onChange?.(event);
    onValueChange?.(event.currentTarget.value);
  };
  const controlProps = {
    ...nativeProps,
    id: controlID,
    className: [styles.control, className].filter(Boolean).join(" "),
    onChange: handleChange,
    children,
  };

  if (render) {
    return cloneElement(render, controlProps as never);
  }

  return <input ref={ref as Ref<HTMLInputElement>} {...controlProps} />;
});

export const FieldDescription = forwardRef<HTMLParagraphElement, FieldDescriptionProps>(
  function FieldDescription({ className, ...props }, ref) {
    return (
      <p
        ref={ref}
        className={[styles.description, className].filter(Boolean).join(" ")}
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
    <div ref={ref} className={[styles.error, className].filter(Boolean).join(" ")} {...props} />
  );
});

export const FieldItem = forwardRef<HTMLDivElement, FieldItemProps>(function FieldItem(
  { className, ...props },
  ref,
) {
  return (
    <div ref={ref} className={[styles.item, className].filter(Boolean).join(" ")} {...props} />
  );
});

// oxlint-disable-next-line react/only-export-components
export const Field = Object.assign(FieldRoot, {
  Root: FieldRoot,
  Label: FieldLabel,
  Control: FieldControl,
  Description: FieldDescription,
  Error: FieldError,
  Item: FieldItem,
});
