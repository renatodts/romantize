import { expect, test } from "vitest";
import { cardProblem, installmentChoices, sendingProblem } from "./card.ts";

test("each reason has its own sentence, and an unknown one has a general one", () => {
  const known = ["insufficient_amount", "bad_filled_card_data", "required_call_for_authorize", "card_disabled"];
  const sentences = [...known, "something_new"].map(cardProblem);
  expect(new Set(sentences).size).toBe(5);
  expect(cardProblem("something_new")).toBe(cardProblem("refused"));
  expect(sendingProblem("too_many_cards")).toMatch(/Pix/);
});

test("the installments go from 1 to 12, and never add up to less than the total", () => {
  const choices = installmentChoices(10000);
  expect(choices).toHaveLength(12);
  expect(choices[0]?.text).toBe("1 vez de R$ 100");
  expect(choices[2]?.text).toBe("3 vezes de R$ 33,34");
});
