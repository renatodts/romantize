import {
  type Account,
  type Address,
  addressFields,
  type CepAddress,
  type CustomerField,
  type CustomerForm,
  type FieldProblem,
  formatCep,
  formatCpf,
  formatWhatsapp,
  type OrderForm,
} from "@romantize/core";

export const emptyAddress: Address = {
  cep: "",
  street: "",
  number: "",
  complement: "",
  district: "",
  city: "",
  state: "",
};

export const emptyForm: CustomerForm = { name: "", email: "", whatsapp: "", cpf: "", ...emptyAddress };

const digits = (text: string) => text.replace(/\D/g, "");

/** The CEP once all of it is typed. */
export function wholeCep(text: string) {
  const cep = digits(text);
  return cep.length === 8 ? cep : null;
}

/** A finished field as people write it. What does not look finished stays as it was typed. */
export function tidy(field: CustomerField, text: string) {
  const value = text.trim();
  const number = digits(value);
  if (field === "cep" && number.length === 8) return formatCep(number);
  if (field === "cpf" && number.length === 11) return formatCpf(number);
  if (field === "whatsapp" && (number.length === 10 || number.length === 11)) {
    return formatWhatsapp(`55${number}`).replace("+55 ", "");
  }
  return value;
}

/** Puts the address of the CEP in the form, except where the customer typed after giving that CEP. */
export function fillAddress<T extends Address>(form: T, address: CepAddress, typed: ReadonlySet<string>): T {
  const filled: Address = { ...form };
  for (const field of ["street", "district", "city", "state"] as const) {
    if (!typed.has(field) || !form[field].trim()) filled[field] = address[field];
  }
  return { ...form, ...filled };
}

/** Takes out what the last CEP filled in. What the customer wrote over it stays. */
export function clearAddress<T extends Address>(form: T, filled: CepAddress): T {
  const cleared: Address = { ...form };
  for (const field of ["street", "district", "city", "state"] as const) {
    if (form[field].trim() === filled[field]) cleared[field] = "";
  }
  return { ...form, ...cleared };
}

/** The whole form as it is sent, the same whether or not the last field was left. */
export function tidyForm(form: CustomerForm): CustomerForm {
  return Object.fromEntries(
    Object.entries(form).map(([field, text]) => [field, tidy(field as CustomerField, text)]),
  ) as unknown as CustomerForm;
}

/** The form of a pickup, which asks for no address. What was typed before that choice is not sent. */
export function withoutAddress(form: CustomerForm): CustomerForm {
  const { name, email, whatsapp, cpf } = form;
  return { ...emptyForm, name, email, whatsapp, cpf };
}

/** What the account knows, where the customer typed nothing yet. The order has the email of the account. */
export function withAccount(form: CustomerForm, account: Account): CustomerForm {
  const filled = { ...form, email: account.email };
  for (const field of ["name", "whatsapp", "cpf"] as const) {
    if (!form[field].trim()) filled[field] = account[field];
  }
  return filled;
}

/** The saved address to start with, unless the customer already typed one. */
export const startingAddress = (form: CustomerForm, account: Account) =>
  addressFields.some((field) => form[field].trim()) ? undefined : account.addresses[0];

/** Takes out what came from the account. What the customer wrote over it stays. */
export function withoutAccount(form: CustomerForm, account: Account): CustomerForm {
  const cleared = { ...form, email: "" };
  for (const field of ["name", "whatsapp", "cpf"] as const) {
    if (form[field] === account[field]) cleared[field] = "";
  }
  return cleared;
}

export type OrderContent = Omit<OrderForm, "requestKey">;

/** Gives the same key to the same order, so that trying again never makes a second one. */
export function createRequestKeys(newKey: () => string) {
  let last = { content: "", key: "" };
  return {
    keyFor({ payment, account, remember, ...order }: OrderContent) {
      // These can change after the order is made, so they do not make another one.
      const content = JSON.stringify(order);
      if (content !== last.content) last = { content, key: newKey() };
      return last.key;
    },
    /** The key belongs to an order that is over, or to another one. */
    forget() {
      last = { content: "", key: "" };
    },
  };
}

const invalid: Partial<Record<CustomerField, string>> = {
  email: "Este email não parece completo.",
  whatsapp: "Use o DDD e o número, como 48 93618-2576.",
  cpf: "Este CPF não existe. Confira os números.",
  cep: "Use um CEP como 88010-000.",
  state: "Use a sigla do estado, como SC.",
};

export function problemText(field: CustomerField, problem: FieldProblem | undefined) {
  if (!problem) return undefined;
  if (problem === "required") return "Preencha este campo.";
  if (problem === "too_long") return "O texto é longo demais.";
  return invalid[field] ?? "Confira este campo.";
}

/** What went wrong with the whole order, for the customer to know what to do next. */
export function orderProblem(code: string) {
  const messages: Record<string, string> = {
    invalid: "Confira os campos marcados.",
    price_changed: "O preço ou o frete mudou agora há pouco. Confira o novo total antes de pagar.",
    sold_out: "Não há mais tantas unidades. Confira as novas quantidades antes de pagar. Nada foi cobrado.",
    not_for_sale: "Uma das velas saiu da venda pelo site. Confira o que ficou antes de pagar. Nada foi cobrado.",
    no_shipping: "Nenhuma transportadora atende este CEP pelo site.",
    no_pickup: "A retirada deixou de ser oferecida agora há pouco. Escolha como receber. Nada foi cobrado.",
    unavailable: "Não conseguimos confirmar o frete agora. Tente de novo em instantes.",
    offline: "Sem resposta. Confira a internet e tente de novo: o mesmo pedido não é feito duas vezes.",
    sale_over: "Este link deixou de valer agora há pouco. Fale com a gente no WhatsApp. Nada foi cobrado.",
    too_many_waiting:
      "Já existe um pedido com estas velas esperando o pagamento, e juntos eles passam do limite de unidades. Pague ou cancele aquele pedido, pelo link que está no seu email, ou fale com a gente no WhatsApp. Nada foi cobrado.",
    signed_out: "A conta que estava aberta mudou. Confira os seus dados e tente de novo.",
    store_off: "A venda pelo site está fechada agora. Nada foi cobrado.",
    too_many: "Foram muitas tentativas. Espere um pouco antes de tentar de novo.",
  };
  return messages[code] ?? "Não conseguimos confirmar o pedido. Tente de novo: o mesmo pedido não é feito duas vezes.";
}
