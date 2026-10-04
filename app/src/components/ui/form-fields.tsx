import { useSelector } from "@tanstack/react-form";
import { Field, type FieldControlProps } from "./field";
import { FieldFrame, type FieldFrameProps } from "./field-frame";
import { OptionField, type OptionFieldProps } from "./option-field";
import { useFieldContext } from "./form-context";

type LabeledField = Pick<FieldFrameProps, "label" | "description" | "error" | "className">;

type InputFieldProps = LabeledField &
  Omit<FieldControlProps, "name" | "value" | "onValueChange" | "onBlur" | "className">;

export function InputField({ label, description, error, className, ...props }: InputFieldProps) {
  const field = useFieldContext<string>();
  const value = useSelector(field.store, (state) => state.value);
  return (
    <FieldFrame label={label} description={description} error={error} className={className}>
      <Field.Control
        {...props}
        name={field.name}
        value={value}
        onValueChange={field.handleChange}
        onBlur={field.handleBlur}
      />
    </FieldFrame>
  );
}

type SelectFieldProps = LabeledField &
  Omit<OptionFieldProps<string>, "name" | "value" | "onValueChange" | "onBlur" | "className">;

export function SelectField({ label, description, error, className, ...props }: SelectFieldProps) {
  const field = useFieldContext<string>();
  const value = useSelector(field.store, (state) => state.value);
  return (
    <FieldFrame label={label} description={description} error={error} className={className}>
      <OptionField
        {...props}
        name={field.name}
        value={value || null}
        onValueChange={(nextValue) => field.handleChange(nextValue ?? "")}
        onBlur={field.handleBlur}
      />
    </FieldFrame>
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
