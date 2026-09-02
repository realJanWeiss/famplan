import { Form as BaseForm } from "@base-ui/react/form";
import type { AnyFormApi } from "@tanstack/react-form";
import type { ComponentPropsWithoutRef } from "react";

type FormProps = Omit<ComponentPropsWithoutRef<typeof BaseForm>, "onFormSubmit"> & {
  formApi: Pick<AnyFormApi, "handleSubmit">;
};

export function Form({ formApi, ...props }: FormProps) {
  return <BaseForm {...props} onFormSubmit={() => void formApi.handleSubmit()} />;
}
