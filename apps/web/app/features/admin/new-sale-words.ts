import {
  type AskedSale,
  type BagItem,
  type BoardSale,
  bagLimits,
  type CustomerForm,
  type Delivery,
  type FieldProblem,
  formatPhone,
  formatPrice,
  mostDiscount,
  parsePrice,
  type RequestCard,
  type SaleCandle,
  type SaleForm,
  type SaleFormStart,
  type SaleRequest,
  type SaleRequestKind,
  type ShippingOption,
  saleTotal,
} from "@romantize/core";
import { emptyForm, tidy, withoutAddress } from "../store/checkout.ts";
import { whyFailed } from "./message-words.ts";

/** What somebody of the team types about a purchase, before it is a sale. */
export interface Draft extends CustomerForm {
  contactId: string | null;
  delivery: Delivery;
  shippingId: string;
  items: BagItem[];
  discount: string;
  /** What is charged for the shipping. Empty: the customer chooses and pays. */
  shipping: string;
  /** That price came from the way that was chosen, and follows it. */
  isQuoted: boolean;
  received: boolean;
}

/** A field when it is left, as people write it. */
export function tidyField(field: keyof CustomerForm, text: string) {
  const digits = text.replace(/\D/g, "");
  if (field === "whatsapp" && (digits.length === 10 || digits.length === 11)) return formatPhone(`55${digits}`);
  return field === "state" ? text.trim().toUpperCase() : tidy(field, text);
}

export const tidyMoney = (text: string) => {
  const cents = centsOf(text);
  return cents ? formatPrice(cents) : cents === 0 ? "R$ 0" : text.trim();
};

/** Null when it is empty, and undefined when it is no price. */
export function centsOf(text: string): number | null | undefined {
  const typed = text.trim();
  if (!typed) return null;
  if (/^(R\$\s*)?0+(,0{1,2})?$/.test(typed)) return 0;
  return parsePrice(typed) ?? undefined;
}

export function draftOf(known: SaleFormStart["known"]): Draft {
  if (!known) {
    return { ...emptyForm, contactId: null, delivery: "carrier", shippingId: "", items: [], discount: "", shipping: "", isQuoted: false, received: false };
  }
  const { version: _, discountCents, shippingCents, items, ...rest } = known;
  const texts = Object.fromEntries(
    (Object.keys(emptyForm) as (keyof CustomerForm)[]).map((field) => [
      field,
      field === "whatsapp" ? known.whatsapp && formatPhone(known.whatsapp) : tidyField(field, known[field]),
    ]),
  ) as unknown as CustomerForm;
  return {
    ...rest,
    ...texts,
    items: items.map(({ sizeId, quantity }) => ({ sizeId, quantity })),
    discount: discountCents ? formatPrice(discountCents) : "",
    shipping: shippingCents === null ? "" : tidyMoney(formatPrice(shippingCents)),
    isQuoted: false,
  };
}

/** What a candle of the form is and costs. One that left the site keeps the name that it had. */
export function candleOf({ candles, known }: Pick<SaleFormStart, "candles" | "known">, sizeId: string): SaleCandle {
  const now = candles.find((candle) => candle.sizeId === sizeId);
  if (now) return now;
  const before = known?.items.find((item) => item.sizeId === sizeId);
  return { sizeId, name: before?.name ?? "Vela", size: before?.size ?? "", priceCents: before?.priceCents ?? 0, sale: "off", available: null };
}

/** What is wrong with a candle of the form, for whoever is typing. What was paid is owed, whatever is left of it. */
export function candleProblem({ sale, available }: SaleCandle, quantity: number, { received, isChange }: { received: boolean; isChange: boolean }) {
  if (received || isChange) return undefined;
  if (sale === "off") return "Saiu do site. Tire para continuar.";
  if (available === null || quantity <= available) return undefined;
  return available <= 0 ? "Acabou no estoque." : available === 1 ? "Só tem 1 no estoque." : `Só tem ${available} no estoque.`;
}

export function withQuantity(items: BagItem[], sizeId: string, quantity: number): BagItem[] {
  if (quantity <= 0) return items.filter((item) => item.sizeId !== sizeId);
  const units = Math.min(quantity, bagLimits.units);
  if (items.some((item) => item.sizeId === sizeId)) return items.map((item) => (item.sizeId === sizeId ? { sizeId, quantity: units } : item));
  return items.length < bagLimits.sizes ? [...items, { sizeId, quantity: units }] : items;
}

export interface Sum {
  itemsCents: number;
  discountCents: number;
  shippingCents: number | null;
  totalCents: number;
  problems: Partial<Record<"discountCents" | "shippingCents", string>>;
}

export function sumOf(draft: Draft, start: SaleFormStart): Sum {
  const items = draft.items.map(({ sizeId, quantity }) => ({ quantity, priceCents: candleOf(start, sizeId).priceCents }));
  const itemsCents = saleTotal(items, 0, null);
  const [discount, typed] = [centsOf(draft.discount), centsOf(draft.shipping)];
  const discountCents = discount ?? 0;
  const shippingCents = draft.delivery === "pickup" ? null : (typed ?? null);
  const problems: Sum["problems"] = {};
  if (discount === undefined) problems.discountCents = "Use um valor como 10,00.";
  else if (discountCents > itemsCents * mostDiscount) problems.discountCents = `O desconto vai até metade das velas: ${formatPrice(Math.floor(itemsCents * mostDiscount))}.`;
  if (draft.delivery !== "pickup" && typed === undefined) problems.shippingCents = "Use um valor como 30,00.";
  return { itemsCents, discountCents, shippingCents, totalCents: saleTotal(items, discountCents, shippingCents), problems };
}

/** What is sent. `version` is of a sale that is changed, and `replaces` a refused request. */
export function formOf(draft: Draft, sum: Sum, { id, version, replaces }: Pick<SaleForm, "id" | "version" | "replaces">): SaleForm {
  const { contactId, delivery, shippingId, items, received } = draft;
  const texts = Object.fromEntries((Object.keys(emptyForm) as (keyof CustomerForm)[]).map((field) => [field, tidyField(field, draft[field])]));
  const customer = texts as unknown as CustomerForm;
  return {
    ...(delivery === "pickup" ? withoutAddress(customer) : customer),
    id,
    contactId,
    delivery,
    shippingId: delivery === "pickup" ? "" : shippingId,
    items,
    discountCents: sum.discountCents,
    shippingCents: sum.shippingCents,
    received,
    totalCents: sum.totalCents,
    ...(version !== undefined && { version }),
    ...(replaces && { replaces }),
  };
}

/** What an order needs and was not typed, in words. */
export function missingOf(draft: Draft): string[] {
  const is = (field: keyof CustomerForm) => draft[field].trim() !== "";
  const missing: string[] = [];
  if (!is("name")) missing.push("nome");
  if (!is("whatsapp")) missing.push("WhatsApp");
  if (!is("email")) missing.push("email");
  if (!is("cpf")) missing.push("CPF");
  if (draft.delivery === "carrier" && !(["cep", "street", "number", "district", "city", "state"] as const).every(is)) missing.push("endereço");
  return missing;
}

export const listOf = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} e ${words.at(-1)}`);

/** What happens once the sale is there: its link goes, its message opens, its paid order is made, or nothing. */
export type After = "crm" | "email" | "open" | "paid" | "only";

export const afterNames: Record<After, string> = {
  crm: "Criar e enviar pelo WhatsApp",
  email: "Criar e enviar por email",
  open: "Criar e abrir a mensagem",
  paid: "Criar pedido pago",
  only: "Só criar",
};

/** What the button does, and then what its arrow has. */
export function aftersOf(draft: Draft, whatsappBy: SaleFormStart["whatsappBy"]): After[] {
  if (draft.received && missingOf(draft).length === 0) return ["paid"];
  const chat: After = whatsappBy === "crm" ? "crm" : "open";
  const [whatsapp, email] = [draft.whatsapp.trim(), draft.email.trim()];
  if (whatsapp) return [chat, ...(email ? (["email"] as const) : []), "only"];
  return email ? ["email", "only"] : [chat];
}

/** Puts a way to send in the form, with its price as what is charged. */
export const withOption = (draft: Draft, option: ShippingOption | undefined): Draft =>
  option
    ? { ...draft, shippingId: option.id, shipping: tidyMoney(formatPrice(option.priceCents)), isQuoted: true }
    : { ...draft, shippingId: "", ...(draft.isQuoted && { shipping: "", isQuoted: false }) };

/** The form after the carriers answered: the way that was chosen may have another price now, or be gone. */
export function withQuote(draft: Draft, options: ShippingOption[]): Draft {
  if (!draft.shippingId) return draft;
  const option = options.find(({ id }) => id === draft.shippingId);
  if (!option) return withOption(draft, undefined);
  return draft.isQuoted ? withOption(draft, option) : draft;
}

/** What to look a contact up by. Null while it is too little. */
export function contactQuery(field: "name" | "whatsapp", text: string) {
  if (field === "name") return text.trim().length >= 3 ? text.trim() : null;
  const digits = text.replace(/\D/g, "");
  return digits.length >= 4 ? digits : null;
}

const doings: Record<SaleRequestKind, string> = {
  create: "O CRM ainda não cria vendas pela loja.",
  change: "O CRM ainda não muda vendas pela loja.",
  lose: "O CRM ainda não dá vendas como perdidas pela loja.",
};

const reasons: Record<string, string> = {
  no_answer: "O CRM não respondeu por 3 dias.",
  ordered: "O cliente já seguiu para o pagamento.",
  unreadable: "O CRM respondeu algo que a loja não entendeu.",
  sale_changed: "A venda mudou no CRM depois que esta página abriu.",
  sale_not_won: "A venda não está mais ganha no CRM.",
  sale_already_paid: "A venda já foi paga.",
};

/** Why the CRM did not do it: what it wrote, or what its code means. */
export function whyRefused(kind: SaleRequestKind, { problem, said }: Pick<AskedSale, "problem" | "said">) {
  if (problem === "not_ready") return doings[kind];
  return said || reasons[problem] || whyFailed({ problem, said });
}

export interface RequestLine {
  text: string;
  /** Why, when something is known. */
  why: string;
  bad: boolean;
}

/** How a request is, for its card. */
export function requestLine({ kind, state, problem, said, inDoubt }: SaleRequest): RequestLine {
  const why = problem || said ? whyRefused(kind, { problem, said }) : "";
  if (state === "told") return { text: "Saindo do quadro: perdida no CRM", why: "", bad: false };
  if (state === "asking") return { text: "Esperando o CRM", why, bad: false };
  if (problem === "ordered") return { text: "O cliente seguiu com a compra", why: "", bad: true };
  if (inDoubt) return { text: "O CRM não respondeu", why, bad: true };
  const texts: Record<SaleRequestKind, string> = {
    create: "O CRM recusou o pedido",
    change: "O CRM recusou a mudança",
    lose: "O CRM não deu a venda como perdida",
  };
  return { text: texts[kind], why, bad: true };
}

/** What can be done about a purchase that the CRM did not confirm. `asks`: whether it is still asked. */
export function requestSteps({ request: { state, inDoubt } }: RequestCard, asks: boolean) {
  const isRefused = state === "refused";
  return {
    correct: asks && isRefused && !inDoubt,
    retry: asks && isRefused && inDoubt,
    // Somebody would make again one that the CRM may already have.
    letGo: isRefused || !inDoubt || !asks,
  };
}

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** What the CRM already had of the contact, in the place of what was typed. Null when nothing is another. */
export function keptByCrm(typed: Pick<SaleForm, "name" | "whatsapp" | "email">, sale: Pick<BoardSale, "name" | "whatsapp" | "email">) {
  const kept: string[] = [];
  const digits = typed.whatsapp.replace(/\D/g, "");
  if (typed.name && sale.name && fold(typed.name) !== fold(sale.name)) kept.push(`o nome ${sale.name}`);
  if (digits && sale.whatsapp && !sale.whatsapp.endsWith(digits.slice(-8))) kept.push(`o WhatsApp ${formatPhone(sale.whatsapp)}`);
  if (typed.email && sale.email && fold(typed.email) !== fold(sale.email)) kept.push(`o email ${sale.email}`);
  return kept.length > 0 ? `O CRM já tinha este contato, e ficou ${listOf(kept)}.` : null;
}

/** Whether an answer leaves no doubt that nothing was sent, so that the next one is another request. */
export const isSettled = (status: number, code: string) => status > 0 && status < 500 && code !== "request_reused";

export function formProblem(code: string) {
  const messages: Record<string, string> = {
    price_changed: "O preço de uma vela mudou agora há pouco. Confira o novo total. Nada foi enviado.",
    sold_out: "Não há mais tantas velas no estoque. Nada foi enviado.",
    not_for_sale: "Uma das velas saiu do site. Tire a vela para continuar. Nada foi enviado.",
    crm_waiting: "O CRM ainda não respondeu ao último pedido sobre esta venda. Espere a resposta.",
    request_reused: "A primeira versão deste pedido já foi enviada ao CRM. Veja no quadro como ela ficou, antes de mudar algo.",
    not_now: "Isto não se aplica mais. Volte ao quadro e veja como está agora.",
    offline: "Sem resposta. Tente de novo: o mesmo pedido nunca é criado duas vezes.",
  };
  return messages[code];
}

const invalid: Record<string, string> = { cpf: "Este CPF não existe. Confira os números.", items: "Confira as velas e as quantidades." };

export function formFieldProblem(field: string, problem: FieldProblem | undefined) {
  if (!problem) return undefined;
  if (field === "items" && problem === "required") return "Escolha pelo menos uma vela.";
  if (field === "whatsapp" && problem === "required") return "Preencha o WhatsApp ou o email.";
  return problem === "invalid" ? invalid[field] : undefined;
}
