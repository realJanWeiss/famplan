import { forwardRef, type ButtonHTMLAttributes } from "react";
import styles from "./button.module.css";

export type ButtonVariant = "primary" | "secondary" | "danger";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
};

const variantClassNames: Record<ButtonVariant, string | undefined> = {
  primary: undefined,
  secondary: styles.secondary,
  danger: styles.danger,
};

function getButtonClassName(variant: ButtonVariant, className: ButtonProps["className"]) {
  const baseClassName = [styles.button, variantClassNames[variant]].filter(Boolean).join(" ");
  return [baseClassName, className].filter(Boolean).join(" ");
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", className, ...props },
  ref,
) {
  return <button ref={ref} className={getButtonClassName(variant, className)} {...props} />;
});
