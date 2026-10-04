import { createFormHook } from "@tanstack/react-form";
import { fieldContext, formContext } from "./form-context";
import { InputField, SelectField, QuantityField, UnitField } from "./form-fields";

export const { useAppForm, withForm, withFieldGroup } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: {
    Input: InputField,
    Select: SelectField,
    Quantity: QuantityField,
    Unit: UnitField,
  },
  formComponents: {},
});
