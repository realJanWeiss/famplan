import { NumberField as BaseNumberField } from "@base-ui/react/number-field";
import { forwardRef, type ComponentPropsWithoutRef, type ComponentPropsWithRef } from "react";
import controlStyles from "./control.module.css";
import styles from "./number-field.module.css";
import { styledClassName } from "./styled-class-name";

export type NumberFieldProps = Omit<
  ComponentPropsWithoutRef<typeof BaseNumberField.Root>,
  "children"
> & {
  showStepper?: boolean;
  decrementLabel?: string;
  incrementLabel?: string;
  inputProps?: ComponentPropsWithRef<typeof BaseNumberField.Input>;
};

export const NumberField = forwardRef<HTMLDivElement, NumberFieldProps>(function NumberField(
  {
    showStepper = true,
    decrementLabel = "Decrease value",
    incrementLabel = "Increase value",
    inputProps,
    ...props
  },
  ref,
) {
  return (
    <BaseNumberField.Root ref={ref} {...props}>
      <BaseNumberField.Group className={showStepper ? styles.stepper : undefined}>
        {showStepper && (
          <BaseNumberField.Decrement className={styles.button} aria-label={decrementLabel}>
            −
          </BaseNumberField.Decrement>
        )}
        <BaseNumberField.Input
          {...inputProps}
          className={styledClassName(
            `${controlStyles.control} ${styles.input}`,
            inputProps?.className,
          )}
        />
        {showStepper && (
          <BaseNumberField.Increment className={styles.button} aria-label={incrementLabel}>
            +
          </BaseNumberField.Increment>
        )}
      </BaseNumberField.Group>
    </BaseNumberField.Root>
  );
});
