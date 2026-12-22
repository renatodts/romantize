import { formatPrice, mostInstallments } from "@romantize/core";

const problems: Record<string, string> = {
  insufficient_amount: "O cartão não tem limite ou saldo para este valor. Tente outro cartão, mais vezes ou o Pix.",
  bad_filled_card_data: "Algum dado do cartão não confere. Confira o número, a validade e o código.",
  required_call_for_authorize: "O banco pediu a sua autorização. Ligue para ele e tente de novo, ou pague de outro jeito.",
  card_disabled: "Este cartão está desativado. Ative com o seu banco ou use outro.",
  invalid_installments: "Este cartão não aceita esse número de vezes. Escolha outro.",
  max_attempts_exceeded: "O cartão chegou ao limite de tentativas. Use outro cartão ou o Pix.",
  not_made: "A cobrança não chegou ao cartão. Tente de novo.",
};

/** Why a card was refused, for the customer to know what to do next. */
export const cardProblem = (code: string) =>
  problems[code] ?? "O pagamento com o cartão não foi aprovado. Tente outro cartão ou o Pix.";

/** `3 vezes de R$ 27,97`, for each number of installments. */
export const installmentChoices = (cents: number) =>
  Array.from({ length: mostInstallments }, (_, index) => {
    const times = index + 1;
    return { times, text: `${times === 1 ? "1 vez" : `${times} vezes`} de ${formatPrice(Math.ceil(cents / times))}` };
  });

/** What went wrong before the card had an answer. */
export function sendingProblem(code: string) {
  if (code === "too_many_cards") return "Este pedido já teve muitos cartões recusados. Pague com Pix ou fale com a gente.";
  if (code === "too_many") return "Foram muitas tentativas. Espere um pouco ou pague com Pix.";
  return "Não tivemos a resposta do cartão. Tente de novo: enquanto uma tentativa é conferida, outra não é cobrada.";
}
