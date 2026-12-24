import type { Order, PaidBy } from "./store.ts";

/** `R$ 70`, `R$ 69,90`, `R$ 1.250`: cents appear only when there are any. */
export function formatPrice(cents: number) {
  const reais = String(Math.trunc(cents / 100)).replace(/\B(?=(\d{3})+$)/g, ".");
  const rest = cents % 100;
  return rest ? `R$ ${reais},${String(rest).padStart(2, "0")}` : `R$ ${reais}`;
}

/** `69,90`, `R$ 1.250` or `70`, in cents. Null for zero, and for `69.90`, which could mean two things. */
export function parsePrice(text: string) {
  const match = /^(?:R\$\s*)?(\d{1,3}(?:\.\d{3})+|\d{1,5})(?:,(\d{1,2}))?$/.exec(text);
  if (!match?.[1]) return null;
  const cents = Number(match[1].replaceAll(".", "")) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents > 0 && cents < 10_000_000 ? cents : null;
}

/** `17/12/2026`, from `2026-12-17`. */
export const formatDay = (day: string) => day.split("-").reverse().join("/");

/** `5548936182576` as `+55 48 93618-2576`. Any other shape keeps only the plus sign. */
export function formatWhatsapp(digits: string) {
  return digits.replace(/^(55)(\d{2})(\d{4,5})(\d{4})$/, "$1 $2 $3-$4").replace(/^/, "+");
}

/** `5548999990010` as `(48) 99999-0010`. A number of another country keeps its code. */
export function formatPhone(digits: string) {
  const parts = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(digits);
  return parts ? `(${parts[1]}) ${parts[2]}-${parts[3]}` : formatWhatsapp(digits);
}

/** Opens a conversation with this number, with the message already typed. */
export function whatsappUrl(digits: string, message: string) {
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function orderQuestion(number: number) {
  return `Olá! Preciso de ajuda com o pedido ${number}.`;
}

export function formatCnpj(cnpj: string) {
  return cnpj.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, "$1.$2.$3/$4-$5");
}

export function formatCpf(cpf: string) {
  return cpf.replace(/^(.{3})(.{3})(.{3})(.{2})$/, "$1.$2.$3-$4");
}

export function formatCep(cep: string) {
  return cep.replace(/^(\d{5})(\d{3})$/, "$1-$2");
}

const counts = ["Nenhuma", "Uma", "Duas", "Três", "Quatro", "Cinco", "Seis", "Sete", "Oito", "Nove", "Dez"];

/** `Três fragrâncias para desacelerar`: what the home says of a collection. The team types only the end. */
export function fragranceCount(count: number, ending: string) {
  return `${counts[count] ?? count} ${count > 1 ? "fragrâncias" : "fragrância"} ${ending}`.trim();
}

export const workingDays = (days: number) => (days === 1 ? "1 dia útil" : `${days} dias úteis`);

/** `cartão em 3 vezes, R$ 85,90 no total`: how an order was paid. */
export function paidWith({ payment, card, totalCents }: Pick<Order, "payment" | "card" | "totalCents">) {
  if (payment === "outside") return "o que você combinou com a gente";
  if (payment !== "card" || !card) return "Pix";
  const times = card.installments > 1 ? ` em ${card.installments} vezes` : "";
  // The interest is between the customer and the card, so it is told apart from the order's own total.
  const total = card.chargedCents && card.chargedCents !== totalCents ? `, ${formatPrice(card.chargedCents)} no total` : "";
  return `cartão${times}${total}`;
}

/** How long returned money takes to be seen, after the gateway gave it back. */
const refundTimes = {
  pix: "No Pix, costuma chegar em minutos.",
  card: "No cartão, aparece em uma das próximas faturas.",
};

/** When money given back shows up, for both ways to pay if it is not known which one. */
export const refundTime = (method: PaidBy | null = null) =>
  method === "outside" ? "" : method ? refundTimes[method] : `${refundTimes.pix} ${refundTimes.card}`;

/** When a pickup can be collected, counted from the payment. */
export const readyIn = (days: number) => (days === 0 ? "pronta no mesmo dia" : `pronta em até ${workingDays(days)}`);

/** The start of a text, cut between two words. */
export function shorten(text: string, longest: number) {
  if (text.length <= longest) return text;
  const cut = text.slice(0, longest);
  const space = cut.search(/\s\S*$/);
  return `${cut.slice(0, space > 0 ? space : longest - 1).replace(/[\s.,;:]+$/, "")}…`;
}

/** `Cereja & Avelã` as `cereja-avela`, for the address. */
export function slugify(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
