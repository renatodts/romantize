import type { CustomerForm } from "@romantize/core";
import { type Fields, parseCep, parseEmail, parseState, parseWhatsapp } from "../admin/fields.ts";

/** The CPF as 11 digits, or null when its check digits are wrong. */
export function parseCpf(text: string) {
  const cpf = text.replace(/[.\-\s]/g, "");
  if (!/^\d{11}$/.test(cpf) || /^(.)\1+$/.test(cpf)) return null;
  const digit = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += Number(cpf[i]) * (length + 1 - i);
    return ((sum * 10) % 11) % 10;
  };
  return cpf.endsWith(`${digit(9)}${digit(10)}`) ? cpf : null;
}

const noAddress = { cep: "", street: "", number: "", complement: "", district: "", city: "", state: "" };

/** Reads what the customer typed, and refuses in `fields` what is missing or wrong. */
export function readCustomer(fields: Fields, body: Record<string, unknown>, pickup: boolean): CustomerForm {
  const text = (name: keyof CustomerForm, max: number, required = true) =>
    fields.text(name, body[name], { max, required });
  const parsed = (name: keyof CustomerForm, read: (text: string) => string | null) => {
    const value = fields.parsed(name, body[name], read);
    if (value === null) fields.refuse(name, "required");
    return value ?? "";
  };
  const readAddress = () => ({
    cep: parsed("cep", parseCep),
    street: text("street", 120),
    number: text("number", 20),
    complement: text("complement", 60, false),
    district: text("district", 80),
    city: text("city", 80),
    state: parsed("state", parseState),
  });
  const email = parsed("email", parseEmail);
  if (email.length > 200) fields.refuse("email", "too_long");
  return {
    name: text("name", 120),
    email,
    whatsapp: parsed("whatsapp", parseWhatsapp),
    cpf: parsed("cpf", parseCpf),
    ...(pickup ? noAddress : readAddress()),
  };
}
