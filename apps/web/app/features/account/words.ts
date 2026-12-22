import type { AccountOrder, CustomerField, FieldProblem, OrderStage, OrderStatus } from "@romantize/core";
import { problemText as checkoutText } from "../store/checkout";

const signInPath = "/conta/entrar";
export const recoverPath = "/conta/recuperar";
const backToCheckout = "?volta=checkout";

/** Signs in, and comes back to the purchase. */
export const signInToBuy = signInPath + backToCheckout;

/** Where the page says that the account was erased. */
export const erased = "?conta=apagada";

/** Where someone goes after signing in: only ever a page of this site. */
export const afterSignIn = (search: string) => (search === backToCheckout ? "/checkout" : "/conta");

export function fieldText(field: string, problem: FieldProblem | undefined) {
  if (field === "password" && problem === "invalid") return "Use pelo menos 8 caracteres.";
  if (field === "current" && problem === "invalid") return "A senha não está certa.";
  return checkoutText(field as CustomerField, problem);
}

const problems: Record<string, string> = {
  invalid: "Confira os campos marcados.",
  wrong_login: "O email ou a senha não estão certos.",
  wrong_password: "Nada mudou. Confira a sua senha.",
  email_taken: "Este email já tem uma conta.",
  not_found: "Este endereço não existe mais.",
  too_many_addresses: "A conta já tem 10 endereços. Remova um para guardar outro.",
  link_expired: "Este link não vale mais.",
  too_many: "Foram muitas tentativas. Espere um pouco antes de tentar de novo.",
  offline: "Sem resposta. Confira a internet e tente de novo.",
  accounts_off: "A conta está fora do ar agora. Tente de novo mais tarde.",
};

export const problemText = (code: string) => problems[code] ?? "Algo deu errado. Tente de novo em instantes.";

const statusTexts: Record<Exclude<OrderStatus, "paid">, string> = {
  awaiting_payment: "Aguardando pagamento",
  expired: "Não foi pago a tempo",
  canceled: "Cancelado",
};

const stageTexts: Record<OrderStage, string> = {
  paid: "Pago",
  preparing: "Em preparo",
  sent: "Enviado",
  undelivered: "Entrega não realizada",
  delivered: "Entregue",
};

export const statusText = ({ status, stage, gaveUp }: Pick<AccountOrder, "status" | "stage" | "gaveUp">) => {
  if (gaveUp) return "Em cancelamento";
  return status === "paid" ? stageTexts[stage ?? "paid"] : statusTexts[status];
};

/** The day of an order, where the store is. */
export const dayOf = (createdAt: string) =>
  new Date(createdAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
