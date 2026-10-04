import type { ReactNode } from "react";
import { useSelector } from "@tanstack/react-form";
import { Field, type FieldControlProps } from "./field";
import { OptionField, type OptionFieldProps } from "./option-field";
import { useFieldContext } from "./form-context";

type LabeledField = { label: ReactNode; className?: string };

type InputFieldProps = LabeledField &
  Omit<FieldControlProps, "name" | "value" | "onValueChange" | "onBlur" | "className">;

export function InputField({ label, className, ...props }: InputFieldProps) {
  const field = useFieldContext<string>();
  const value = useSelector(field.store, (state) => state.value);
  return (
    <Field.Root className={className}>
      <Field.Label>{label}</Field.Label>
      <Field.Control
        {...props}
        name={field.name}
        value={value}
        onValueChange={field.handleChange}
        onBlur={field.handleBlur}
      />
    </Field.Root>
  );
}

type SelectFieldProps = LabeledField &
  Omit<OptionFieldProps<string>, "name" | "value" | "onValueChange" | "onBlur" | "className">;

export function SelectField({ label, className, ...props }: SelectFieldProps) {
  const field = useFieldContext<string>();
  const value = useSelector(field.store, (state) => state.value);
  return (
    <Field.Root className={className}>
      <Field.Label>{label}</Field.Label>
      <OptionField
        {...props}
        name={field.name}
        value={value || null}
        onValueChange={(nextValue) => field.handleChange(nextValue ?? "")}
        onBlur={field.handleBlur}
      />
    </Field.Root>
  );
}

export function QuantityField(props: InputFieldProps) {
  return <InputField type="number" min="0" step="any" required {...props} />;
}

export type UnitOption = { code: string; name: string; symbol: string };

export function UnitField({
  units,
  ...props
}: Omit<SelectFieldProps, "options"> & { units: readonly UnitOption[] }) {
  return (
    <SelectField
      {...props}
      options={units.map((unit) => ({ value: unit.code, label: `${unit.name} (${unit.symbol})` }))}
    />
  );
}
