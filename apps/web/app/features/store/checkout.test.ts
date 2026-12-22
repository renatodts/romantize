import type { Account } from "@romantize/core";
import { expect, test } from "vitest";
import {
  clearAddress,
  createRequestKeys,
  emptyForm,
  fillAddress,
  orderProblem,
  problemText,
  tidy,
  tidyForm,
  wholeCep,
  startingAddress,
  withAccount,
  withoutAccount,
  withoutAddress,
} from "./checkout.ts";

const paulista = { street: "Avenida Paulista", district: "Bela Vista", city: "São Paulo", state: "SP" };

test("a CEP counts once its 8 digits are there", () => {
  expect(wholeCep("01310-10")).toBeNull();
  expect(wholeCep("01310-100")).toBe("01310100");
  expect(wholeCep("013101000")).toBeNull();
});

test("a finished field is written as people do, and an unfinished one stays", () => {
  expect(tidy("cep", "01310100")).toBe("01310-100");
  expect(tidy("cep", "0131")).toBe("0131");
  expect(tidy("cpf", "52998224725")).toBe("529.982.247-25");
  expect(tidy("whatsapp", "48936182576")).toBe("48 93618-2576");
  expect(tidy("whatsapp", "+55 48 93618-2576")).toBe("+55 48 93618-2576");
  expect(tidy("name", " Ana ")).toBe("Ana");
});

test("the address of a CEP replaces the old one, but not what was typed for this CEP", () => {
  const form = { ...emptyForm, street: "Rua velha", district: "Bairro certo", city: "" };
  expect(fillAddress(form, paulista, new Set(["district", "city"]))).toMatchObject({
    street: "Avenida Paulista",
    district: "Bairro certo",
    city: "São Paulo",
  });
  const town = { street: "", district: "", city: "Urubici", state: "SC" };
  expect(fillAddress(form, town, new Set())).toMatchObject({ street: "", city: "Urubici" });
});

test("another CEP takes out what the last one filled, and leaves what was written", () => {
  const form = { ...emptyForm, ...paulista, district: "Jardins", number: "1000" };
  expect(clearAddress(form, paulista)).toEqual({ ...emptyForm, district: "Jardins", number: "1000" });
});

test("the form is sent the same before and after its last field is left", () => {
  const typed = { ...emptyForm, name: "Ana ", cpf: "52998224725", whatsapp: "4832221111", cep: "01310100" };
  const left = tidyForm(typed);
  expect(left).toMatchObject({ name: "Ana", cpf: "529.982.247-25", cep: "01310-100" });
  expect(tidyForm(left)).toEqual(left);
});

test("the same order keeps its key, and any change gives another", () => {
  let made = 0;
  const keys = createRequestKeys(() => `key-${++made}`);
  const order = { ...emptyForm, items: [{ sizeId: "s", quantity: 1 }], payment: "pix" as const, delivery: "carrier" as const, shippingId: "1", expected: { itemsCents: 1, shippingCents: 2 } };
  expect(keys.keyFor(order)).toBe("key-1");
  expect(keys.keyFor({ ...order })).toBe("key-1");
  expect(keys.keyFor({ ...order, account: true, remember: true })).toBe("key-1");
  expect(keys.keyFor({ ...order, payment: "card" })).toBe("key-1");
  expect(keys.keyFor({ ...order, number: "12" })).toBe("key-2");
  keys.forget();
  expect(keys.keyFor({ ...order, number: "12" })).toBe("key-3");
});

test("a pickup sends who comes, and no address", () => {
  const typed = { ...emptyForm, ...paulista, name: "Ana", cep: "01310100", number: "10" };
  expect(withoutAddress(typed)).toEqual({ ...emptyForm, name: "Ana" });
});

test("every problem has a sentence", () => {
  expect(problemText("cpf", "invalid")).toMatch(/CPF/);
  expect(problemText("name", "required")).toBe("Preencha este campo.");
  expect(problemText("name", undefined)).toBeUndefined();
  expect(orderProblem("sold_out")).toMatch(/Nada foi cobrado/);
  expect(orderProblem("too_many_waiting")).toMatch(/esperando o pagamento.*Nada foi cobrado/);
  expect(orderProblem("offline")).toMatch(/não é feito duas vezes/);
});

const ana: Account = { name: "Ana Souza", email: "ana@example.com", confirmed: false, test: true, whatsapp: "", cpf: "", addresses: [] };

test("the account fills in what is empty, and gives its email to the order", () => {
  expect(withAccount(emptyForm, ana)).toEqual({ ...emptyForm, name: "Ana Souza", email: "ana@example.com" });
  expect(withAccount({ ...emptyForm, name: "Ana S. Lima", email: "outra@example.com" }, ana)).toEqual({
    ...emptyForm,
    name: "Ana S. Lima",
    email: "ana@example.com",
  });
});

test("buying without the account takes out what came from it, and only that", () => {
  const form = { ...withAccount(emptyForm, ana), street: "Rua A" };
  expect(withoutAccount(form, ana)).toEqual({ ...emptyForm, street: "Rua A" });
  expect(withoutAccount({ ...form, name: "Bia" }, ana)).toMatchObject({ name: "Bia", email: "" });
});

test("the account's WhatsApp and CPF go in and out as its name does", () => {
  const full = { ...ana, whatsapp: "48 93618-2576", cpf: "529.982.247-25" };
  const form = withAccount({ ...emptyForm, whatsapp: "11 98888-7777" }, full);
  expect(form).toMatchObject({ whatsapp: "11 98888-7777", cpf: "529.982.247-25" });
  expect(withoutAccount(form, full)).toEqual({ ...emptyForm, whatsapp: "11 98888-7777" });
});

test("the purchase starts with the main address, unless one is being typed", () => {
  const main = { ...paulista, id: "1", main: true, cep: "01310-100", number: "1000", complement: "" };
  expect(startingAddress(emptyForm, { ...ana, addresses: [main] })).toBe(main);
  expect(startingAddress({ ...emptyForm, cep: "8" }, { ...ana, addresses: [main] })).toBeUndefined();
  expect(startingAddress(emptyForm, ana)).toBeUndefined();
});
