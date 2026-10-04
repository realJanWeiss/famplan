import { Combobox } from "@base-ui/react/combobox";
import { Select } from "@base-ui/react/select";
import type { FocusEventHandler, ReactNode } from "react";
import styles from "./option-field.module.css";

export type Option<Value extends string | number = string> = {
  value: Value;
  label: string;
  disabled?: boolean;
};

export type OptionFieldProps<Value extends string | number> = {
  options: readonly Option<Value>[];
  value?: Value | null;
  onValueChange?: (value: Value | null) => void;
  onBlur?: FocusEventHandler<HTMLInputElement | HTMLButtonElement>;
  placeholder?: ReactNode;
  searchPlaceholder?: string;
  emptyMessage?: ReactNode;
  searchable?: boolean;
  name?: string;
  id?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
};

function optionValue<Value extends string | number>(
  options: readonly Option<Value>[],
  value: Value | null | undefined,
) {
  return options.find((option) => Object.is(option.value, value)) ?? null;
}

function handleValueChange<Value extends string | number>(
  onValueChange: OptionFieldProps<Value>["onValueChange"],
  option: Option<Value> | null,
) {
  onValueChange?.(option?.value ?? null);
}

export function OptionField<Value extends string | number>({
  options,
  value,
  onValueChange,
  onBlur,
  placeholder = "Select an option",
  searchPlaceholder = "Search options…",
  emptyMessage = "No options found.",
  searchable = false,
  name,
  id,
  required = false,
  disabled = false,
  className,
  "aria-label": ariaLabel,
}: OptionFieldProps<Value>) {
  const selectedOption = optionValue(options, value);
  const rootClassName = [styles.root, className].filter(Boolean).join(" ");

  if (searchable) {
    return (
      <div className={rootClassName}>
        <Combobox.Root<Option<Value>, false>
          items={options}
          value={selectedOption}
          onValueChange={(option) => handleValueChange(onValueChange, option)}
          itemToStringLabel={(option) => option.label}
          itemToStringValue={(option) => String(option.value)}
          name={name}
          id={id}
          required={required}
          disabled={disabled}
        >
          <Combobox.InputGroup className={styles.inputGroup}>
            <Combobox.Input
              className={styles.input}
              placeholder={searchPlaceholder}
              onBlur={onBlur}
              aria-label={ariaLabel}
            />
            <Combobox.Trigger className={styles.trigger} aria-label="Open options">
              <span aria-hidden="true">⌄</span>
            </Combobox.Trigger>
          </Combobox.InputGroup>
          <Combobox.Portal>
            <Combobox.Positioner className={styles.positioner} sideOffset={4} align="start">
              <Combobox.Popup className={styles.popup}>
                <Combobox.Empty className={styles.empty}>{emptyMessage}</Combobox.Empty>
                <Combobox.List className={styles.list}>
                  {(option: Option<Value>) => (
                    <Combobox.Item
                      key={String(option.value)}
                      value={option}
                      disabled={option.disabled}
                      className={styles.item}
                    >
                      <Combobox.ItemIndicator className={styles.itemIndicator} keepMounted>
                        ✓
                      </Combobox.ItemIndicator>
                      <span>{option.label}</span>
                    </Combobox.Item>
                  )}
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      </div>
    );
  }

  return (
    <div className={rootClassName}>
      <Select.Root<Option<Value>, false>
        items={options}
        value={selectedOption}
        onValueChange={(option) => handleValueChange(onValueChange, option)}
        itemToStringLabel={(option) => option.label}
        itemToStringValue={(option) => String(option.value)}
        name={name}
        id={id}
        required={required}
        disabled={disabled}
      >
        <Select.Trigger className={styles.selectTrigger} onBlur={onBlur} aria-label={ariaLabel}>
          <Select.Value className={styles.value} placeholder={placeholder} />
          <Select.Icon className={styles.icon} aria-hidden="true">
            ⌄
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner
            className={styles.positioner}
            sideOffset={4}
            alignItemWithTrigger={false}
          >
            <Select.Popup className={styles.popup}>
              <Select.List className={styles.list}>
                {options.map((option) => (
                  <Select.Item
                    key={String(option.value)}
                    value={option}
                    disabled={option.disabled}
                    className={styles.item}
                  >
                    <Select.ItemIndicator className={styles.itemIndicator} keepMounted>
                      ✓
                    </Select.ItemIndicator>
                    <Select.ItemText>{option.label}</Select.ItemText>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}
