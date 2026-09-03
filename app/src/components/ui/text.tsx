import type { ComponentPropsWithoutRef } from "react";
import styles from "./text.module.css";

function classNames(...values: Array<string | undefined>) {
  return values.filter(Boolean).join(" ");
}

export function Kicker({ className, ...props }: ComponentPropsWithoutRef<"p">) {
  return <p className={classNames(styles.kicker, className)} {...props} />;
}

export function FormError({ className, ...props }: ComponentPropsWithoutRef<"p">) {
  return <p className={classNames(styles.formError, className)} role="alert" {...props} />;
}
