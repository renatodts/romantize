import { expect, test } from "vitest";
import { afterSignIn, dayOf, fieldText, problemText, statusText } from "./words";

test("after signing in, the only ways are the account and the purchase", () => {
  expect(afterSignIn("?volta=checkout")).toBe("/checkout");
  for (const search of ["", "?volta=https://evil.test", "?volta=//evil.test", "?volta=checkout&x=1"]) {
    expect(afterSignIn(search)).toBe("/conta");
  }
});

test("an order is dated by the day in Brazil", () => {
  expect(dayOf("2026-12-22T02:30:00.000Z")).toBe("21/12/2026");
  expect(dayOf("2026-12-22T03:00:00.000Z")).toBe("22/12/2026");
});

test("every problem has a sentence", () => {
  expect(fieldText("password", "invalid")).toBe("Use pelo menos 8 caracteres.");
  expect(fieldText("name", "required")).toBe("Preencha este campo.");
  expect(fieldText("name", undefined)).toBeUndefined();
  expect(problemText("wrong_login")).not.toBe(problemText("whatever"));
});

test("an order that its customer asked to cancel says so, wherever it is", () => {
  expect(statusText({ status: "paid", stage: "sent", gaveUp: true })).toBe("Em cancelamento");
  expect(statusText({ status: "paid", stage: "sent", gaveUp: false })).toBe("Enviado");
  expect(statusText({ status: "canceled", stage: null, gaveUp: false })).toBe("Cancelado");
});
