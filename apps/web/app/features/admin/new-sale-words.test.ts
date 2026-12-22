import type { RequestCard, SaleCandle, SaleFormStart, SaleRequest } from "@romantize/core";
import { describe, expect, test } from "vitest";
import {
  aftersOf,
  candleOf,
  candleProblem,
  centsOf,
  contactQuery,
  type Draft,
  draftOf,
  formOf,
  isSettled,
  keptByCrm,
  missingOf,
  requestLine,
  requestSteps,
  sumOf,
  tidyField,
  whyRefused,
  withOption,
  withQuantity,
  withQuote,
} from "./new-sale-words.ts";

const candle = (changes: Partial<SaleCandle> = {}): SaleCandle => ({ sizeId: "calma", name: "Calma", size: "170 g", priceCents: 6500, sale: "open", available: 5, ...changes });
const start = (changes: Partial<SaleFormStart> = {}): SaleFormStart => ({ candles: [candle()], pickup: true, whatsappBy: "crm", test: false, known: null, ...changes });
const draft = (changes: Partial<Draft> = {}): Draft => ({ ...draftOf(null), items: [{ sizeId: "calma", quantity: 2 }], ...changes });
const whole = {
  name: "Olga Nery",
  whatsapp: "(48) 99999-0031",
  email: "olga@exemplo.com",
  cpf: "529.982.247-25",
  cep: "01310-100",
  street: "Avenida Paulista",
  number: "1000",
  district: "Bela Vista",
  city: "São Paulo",
  state: "SP",
};
const option = { id: "pac", name: "Correios PAC", priceCents: 4320, days: 8 };

describe("what is typed", () => {
  test("money is empty, a value or wrong", () => {
    expect(["", " ", "0", "R$ 0", "0,00", "30", "R$ 30", "1.250,50", "10.5", "dez"].map(centsOf)).toEqual([null, null, 0, 0, 0, 3000, 3000, 125_050, undefined, undefined]);
  });

  test("fields are left as people write them", () => {
    expect(tidyField("whatsapp", "48999990031")).toBe("(48) 99999-0031");
    expect(tidyField("state", " sp ")).toBe("SP");
    expect(tidyField("cpf", "52998224725")).toBe("529.982.247-25");
    expect(tidyField("whatsapp", "4899")).toBe("4899");
  });

  test("a contact is looked up after 3 letters or 4 digits", () => {
    expect([contactQuery("name", "Ol"), contactQuery("name", "Olg"), contactQuery("whatsapp", "(48) 9"), contactQuery("whatsapp", "(48) 99")]).toEqual([null, "Olg", null, "4899"]);
  });

  test("candles are added, limited and taken out", () => {
    const items = [{ sizeId: "calma", quantity: 1 }];
    expect(withQuantity(items, "belem", 1)).toHaveLength(2);
    expect(withQuantity(items, "calma", 11)).toEqual([{ sizeId: "calma", quantity: 10 }]);
    expect(withQuantity(items, "calma", 0)).toEqual([]);
  });

  test("what is missing in the stock is said, but not for what was paid or already sold", () => {
    const [free, paid, change] = [{ received: false, isChange: false }, { received: true, isChange: false }, { received: false, isChange: true }];
    expect(candleProblem(candle({ available: 1 }), 2, free)).toBe("Só tem 1 no estoque.");
    expect(candleProblem(candle({ available: null }), 9, free)).toBeUndefined();
    expect(candleProblem(candle({ sale: "off" }), 1, free)).toContain("Saiu do site");
    expect([paid, change].map((as) => candleProblem(candle({ available: 0 }), 2, as))).toEqual([undefined, undefined]);
  });

  test("a candle that left the site keeps its name and its price", () => {
    const known = { ...draftOf(null), items: [{ sizeId: "x", name: "Natal", size: "80 g", priceCents: 3000, quantity: 1 }] } as never;
    expect(candleOf(start({ known }), "x")).toMatchObject({ name: "Natal", priceCents: 3000, sale: "off" });
  });
});

describe("the sum", () => {
  test("has the discount and the shipping", () => {
    expect(sumOf(draft({ discount: "R$ 10", shipping: "30" }), start())).toEqual({ itemsCents: 13_000, discountCents: 1000, shippingCents: 3000, totalCents: 15_000, problems: {} });
  });

  test("a shipping that nobody typed is of the customer, and a pickup has none", () => {
    expect(sumOf(draft(), start())).toMatchObject({ shippingCents: null, totalCents: 13_000 });
    expect(sumOf(draft({ delivery: "pickup", shipping: "30" }), start())).toMatchObject({ shippingCents: null, totalCents: 13_000, problems: {} });
    expect(sumOf(draft({ shipping: "0" }), start()).shippingCents).toBe(0);
  });

  test("a discount takes half of the candles at most", () => {
    expect(sumOf(draft({ discount: "65" }), start()).problems).toEqual({});
    expect(sumOf(draft({ discount: "65,01" }), start()).problems.discountCents).toContain("R$ 65");
    expect(sumOf(draft({ discount: "x", shipping: "y" }), start()).problems).toMatchObject({ discountCents: expect.any(String), shippingCents: expect.any(String) });
  });
});

describe("the way to send", () => {
  test("puts its price in what is charged, and follows it until somebody types another", () => {
    const chosen = withOption(draft(), option);
    expect(chosen).toMatchObject({ shippingId: "pac", shipping: "R$ 43,20" });
    expect(withQuote(chosen, [{ ...option, priceCents: 5000 }]).shipping).toBe("R$ 50");
    expect(withQuote({ ...chosen, shipping: "R$ 30", isQuoted: false }, [{ ...option, priceCents: 5000 }]).shipping).toBe("R$ 30");
  });

  test("goes when it is no longer offered, with the price that came from it", () => {
    expect(withQuote(withOption(draft(), option), [])).toMatchObject({ shippingId: "", shipping: "" });
    expect(withQuote({ ...withOption(draft(), option), shipping: "R$ 30", isQuoted: false }, [])).toMatchObject({ shippingId: "", shipping: "R$ 30" });
  });
});

describe("what is sent", () => {
  test("a pickup has no address and no way to send", () => {
    const form = formOf(draft({ ...whole, delivery: "pickup", shippingId: "pac" }), sumOf(draft(), start()), { id: "1" });
    expect(form).toMatchObject({ cep: "", street: "", shippingId: "", name: "Olga Nery", totalCents: 13_000 });
    expect(form).not.toHaveProperty("version");
  });

  test("what is known of a sale comes back the same", () => {
    const known = { ...whole, whatsapp: "5548999990031", complement: "", contactId: "c", delivery: "carrier", shippingId: "pac", items: [{ sizeId: "calma", name: "Calma", size: "170 g", priceCents: 6500, quantity: 2 }], discountCents: 1000, shippingCents: 0, received: false, version: 3 } as never;
    const typed = draftOf(known);
    expect(typed).toMatchObject({ whatsapp: "(48) 99999-0031", discount: "R$ 10", shipping: "R$ 0" });
    expect(formOf(typed, sumOf(typed, start()), { id: "1", version: 3 })).toMatchObject({ discountCents: 1000, shippingCents: 0, items: [{ sizeId: "calma", quantity: 2 }], version: 3 });
  });
});

describe("the button", () => {
  test("goes by what is known and by how messages leave", () => {
    const both = { whatsapp: "48999990031", email: "o@e.com" };
    expect(aftersOf(draft(both), "crm")).toEqual(["crm", "email", "only"]);
    expect(aftersOf(draft({ whatsapp: "48999990031" }), "crm")).toEqual(["crm", "only"]);
    expect(aftersOf(draft(both), "app")).toEqual(["open", "email", "only"]);
    expect(aftersOf(draft({ email: "o@e.com" }), "crm")).toEqual(["email", "only"]);
    expect(aftersOf(draft(), "crm")).toEqual(["crm"]);
  });

  test("makes a paid order only of what was received and is whole", () => {
    expect(aftersOf(draft({ ...whole, received: true }), "crm")).toEqual(["paid"]);
    expect(aftersOf(draft({ ...whole, received: true, cpf: "" }), "crm")[0]).toBe("crm");
    expect(missingOf(draft({ ...whole, cpf: "", number: "" }))).toEqual(["CPF", "endereço"]);
    expect(missingOf(draft({ ...whole, number: "", delivery: "pickup" }))).toEqual([]);
  });
});

describe("what the CRM says", () => {
  const request = (changes: Partial<SaleRequest>): SaleRequest => ({ id: "r", kind: "create", state: "asking", inDoubt: true, problem: "", said: "", by: "Bia", createdAt: "", ...changes });
  const card = (changes: Partial<SaleRequest>) => ({ request: request(changes) }) as RequestCard;

  test("its own words come first, and a code has words of the panel", () => {
    expect(whyRefused("create", { problem: "variant_unknown", said: "Esta vela não existe aqui." })).toBe("Esta vela não existe aqui.");
    expect(whyRefused("create", { problem: "not_ready", said: "" })).toBe("O CRM ainda não cria vendas pela loja.");
    expect(whyRefused("change", { problem: "status_401", said: "" })).toContain("resposta 401");
    expect(whyRefused("change", { problem: "sale_changed", said: "" })).toContain("mudou no CRM");
  });

  test("a request says how it is", () => {
    expect(requestLine(request({}))).toEqual({ text: "Esperando o CRM", why: "", bad: false });
    expect(requestLine(request({ problem: "not_ready" })).why).toContain("ainda não cria");
    expect(requestLine(request({ kind: "lose", state: "told" })).text).toBe("Saindo do quadro: perdida no CRM");
    expect(requestLine(request({ kind: "change", state: "refused", inDoubt: false, said: "Não." }))).toEqual({ text: "O CRM recusou a mudança", why: "Não.", bad: true });
    expect(requestLine(request({ state: "refused", problem: "no_answer" }))).toMatchObject({ text: "O CRM não respondeu", bad: true });
  });

  test("one that may be there is asked again, never corrected, and is not let go while it is asked for", () => {
    expect(requestSteps(card({ state: "asking" }), true)).toEqual({ correct: false, retry: false, letGo: false });
    expect(requestSteps(card({ state: "asking", inDoubt: false }), true).letGo).toBe(true);
    expect(requestSteps(card({ state: "refused" }), true)).toEqual({ correct: false, retry: true, letGo: true });
    expect(requestSteps(card({ state: "refused", inDoubt: false }), true)).toEqual({ correct: true, retry: false, letGo: true });
    expect(requestSteps(card({ state: "asking" }), false)).toEqual({ correct: false, retry: false, letGo: true });
  });

  test("the same id goes again only while nobody knows what happened", () => {
    expect([isSettled(0, "offline"), isSettled(502, "unknown"), isSettled(409, "request_reused"), isSettled(409, "price_changed"), isSettled(400, "invalid")]).toEqual([false, false, false, true, true]);
  });

  test("what the CRM kept of a contact is told", () => {
    const sale = { name: "Olga Nery", whatsapp: "554899990031", email: "olga@e.com" };
    expect(keptByCrm({ name: "olga nery", whatsapp: "(48) 99999-0031", email: "" }, sale)).toBeNull();
    expect(keptByCrm({ name: "Olga", whatsapp: "", email: "o@e.com" }, sale)).toBe("O CRM já tinha este contato, e ficou o nome Olga Nery e o email olga@e.com.");
  });
});
