import type { FieldProblem, OrderStatus } from "@romantize/core";

const signInPath = "/conta/entrar";
export const recoverPath = "/conta/recuperar";
const backToCheckout = "?volta=checkout";

/** Signs in, and comes back to the purchase. */
export const signInToBuy = signInPath + backToCheckout;

/** Where someone goes after signing in: only ever a page of this site. */
export const afterSignIn = (search: string) => (search === backToCheckout ? "/checkout" : "/conta");

const invalid: Record<string, string> = {
  email: "Este email não parece completo.",
  password: "Use pelo menos 8 caracteres.",
};

export function fieldText(field: string, problem: FieldProblem | undefined) {
  if (!problem) return undefined;
  if (problem === "required") return "Preencha este campo.";
  if (problem === "too_long") return "O texto é longo demais.";
  return invalid[field] ?? "Confira este campo.";
}

const problems: Record<string, string> = {
  invalid: "Confira os campos marcados.",
  wrong_login: "O email ou a senha não estão certos.",
  email_taken: "Este email já tem uma conta.",
  link_expired: "Este link não vale mais.",
  too_many: "Foram muitas tentativas. Espere um pouco antes de tentar de novo.",
  offline: "Sem resposta. Confira a internet e tente de novo.",
  accounts_off: "A conta está fora do ar agora. Tente de novo mais tarde.",
};

export const problemText = (code: string) => problems[code] ?? "Algo deu errado. Tente de novo em instantes.";

export const statusText: Record<OrderStatus, string> = {
  awaiting_payment: "Aguardando pagamento",
  paid: "Pago",
  expired: "Não foi pago a tempo",
  canceled: "Cancelado",
};

/** The day of an order, where the store is. */
export const dayOf = (createdAt: string) =>
  new Date(createdAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
