import { Button as BaseButton } from "@base-ui/react/button";
import type { ButtonProps as BaseButtonProps, ButtonState } from "@base-ui/react/button";
import { forwardRef } from "react";
import styles from "./button.module.css";

export type ButtonVariant = "primary" | "secondary" | "danger";

export type ButtonProps = BaseButtonProps & {
  variant?: ButtonVariant;
};

const variantClassNames: Record<ButtonVariant, string | undefined> = {
  primary: undefined,
  secondary: styles.secondary,
  danger: styles.danger,
};

function getButtonClassName(
  variant: ButtonVariant,
  className: ButtonProps["className"],
): string | ((state: ButtonState) => string | undefined) {
  const baseClassName = [styles.button, variantClassNames[variant]].filter(Boolean).join(" ");

  if (typeof className === "function") {
    return (state) => [baseClassName, className(state)].filter(Boolean).join(" ");
  }

  return [baseClassName, className].filter(Boolean).join(" ");
}

export const Button = forwardRef<HTMLElement, ButtonProps>(function Button(
  { variant = "primary", className, ...props },
  ref,
) {
  return <BaseButton ref={ref} className={getButtonClassName(variant, className)} {...props} />;
});
