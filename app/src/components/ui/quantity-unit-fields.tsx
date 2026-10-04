import type { QuantityField, UnitField, UnitOption } from "./form-fields";
import { withFieldGroup } from "./use-app-form";

type QuantityUnitProps = {
  units: readonly UnitOption[];
  quantityProps?: Partial<Parameters<typeof QuantityField>[0]>;
  unitProps?: Partial<Omit<Parameters<typeof UnitField>[0], "units">>;
};

const defaultProps: QuantityUnitProps = { units: [] };

export const QuantityUnitFields = withFieldGroup({
  defaultValues: { quantity: "", unit: "" },
  props: defaultProps,
  render: function Render({ group, units, quantityProps, unitProps }) {
    return (
      <>
        <group.AppField name="quantity">
          {(field) => <field.Quantity label="Quantity" {...quantityProps} />}
        </group.AppField>
        <group.AppField name="unit">
          {(field) => <field.Unit label="Unit" units={units} required {...unitProps} />}
        </group.AppField>
      </>
    );
  },
});
