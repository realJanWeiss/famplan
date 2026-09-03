import type { ComponentPropsWithoutRef } from "react";
import styles from "./panel.module.css";

export type PanelVariant = "default" | "solid";

type PanelProps = ComponentPropsWithoutRef<"section"> & {
  variant?: PanelVariant;
};

const variantClassNames: Record<PanelVariant, string | undefined> = {
  default: undefined,
  solid: styles.solid,
};

export function Panel({ variant = "default", className, ...props }: PanelProps) {
  return (
    <section
      className={[styles.panel, variantClassNames[variant], className].filter(Boolean).join(" ")}
      {...props}
    />
  );
}
