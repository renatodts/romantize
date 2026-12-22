import type { Address, CustomerField, CustomerForm } from "@romantize/core";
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

function reader(fields: Fields, body: Record<string, unknown>) {
  return {
    text: (name: CustomerField, max: number, required = true) => fields.text(name, body[name], { max, required }),
    parsed(name: CustomerField, read: (text: string) => string | null, required = true) {
      const value = fields.parsed(name, body[name], read);
      if (value === null && required) fields.refuse(name, "required");
      return value ?? "";
    },
  };
}

export function readAddress(fields: Fields, body: Record<string, unknown>): Address {
  const { text, parsed } = reader(fields, body);
  return {
    cep: parsed("cep", parseCep),
    street: text("street", 120),
    number: text("number", 20),
    complement: text("complement", 60, false),
    district: text("district", 80),
    city: text("city", 80),
    state: parsed("state", parseState),
  };
}

/** Who buys. An account can be without the last two, and an order cannot. */
export function readPerson(fields: Fields, body: Record<string, unknown>, required: boolean) {
  const { text, parsed } = reader(fields, body);
  return {
    name: text("name", 120),
    whatsapp: parsed("whatsapp", parseWhatsapp, required),
    cpf: parsed("cpf", parseCpf, required),
  };
}

/** Reads what the customer typed, and refuses in `fields` what is missing or wrong. */
export function readCustomer(fields: Fields, body: Record<string, unknown>, pickup: boolean): CustomerForm {
  const { name, whatsapp, cpf } = readPerson(fields, body, true);
  const email = reader(fields, body).parsed("email", parseEmail);
  if (email.length > 200) fields.refuse("email", "too_long");
  // In this order: it is part of the hash that knows a request again.
  return { name, email, whatsapp, cpf, ...(pickup ? noAddress : readAddress(fields, body)) };
}
