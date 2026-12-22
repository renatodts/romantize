import type { AddressField } from "@romantize/core";
import type { ComponentProps } from "react";
import { Field } from "./field";

interface AddressFieldsProps {
  field: (name: AddressField) => Omit<ComponentProps<typeof Field>, "label">;
  /** What to say about the CEP. */
  cepNote: string | undefined;
}

export function AddressFields({ field, cepNote }: AddressFieldsProps) {
  return (
    <>
      <Field
        label="CEP"
        inputMode="numeric"
        autoComplete="postal-code"
        className="half"
        hint={cepNote}
        {...field("cep")}
      />
      <Field label="Rua" autoComplete="address-line1" {...field("street")} />
      <Field label="Número" className="third" autoComplete="off" {...field("number")} />
      <Field
        label="Complemento (opcional)"
        className="two-thirds"
        autoComplete="address-line2"
        {...field("complement")}
      />
      <Field label="Bairro" autoComplete="address-level3" {...field("district")} />
      <Field label="Cidade" className="two-thirds" autoComplete="address-level2" {...field("city")} />
      <Field label="Estado" className="third" autoComplete="address-level1" maxLength={2} {...field("state")} />
    </>
  );
}
