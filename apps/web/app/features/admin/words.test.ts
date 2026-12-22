import { expect, test } from "vitest";
import { ApiError, loginPageFor } from "./api.ts";
import { describeChange, groupMissing, errorMessage, fieldMessage, logTitle } from "./words.ts";

test("each change reads as a sentence", () => {
  const read = (field: string, from: string | number | boolean | null, to: typeof from, size?: string) =>
    describeChange({ field, from, to, size });
  expect(read("priceCents", 5000, 5490, "100 g")).toBe("100 g: preço de R$ 50 para R$ 54,90");
  expect(read("weightG", null, 310, "100 g")).toBe("100 g: peso de vazio para 310 g");
  expect(read("stock", 0, 12, "150 g")).toBe("150 g: estoque de 0 para 12");
  expect(read("published", true, false)).toBe("retirado do site");
  expect(read("sizeRemoved", 5000, null, "100 g")).toBe("tamanho 100 g removido");
  expect(read("tracksStock", true, false)).toBe("controle de estoque desligado");
  expect(read("tracksStock", false, true)).toBe("controle de estoque ligado");
  expect(read("pickup", false, true)).toBe("retirada em Florianópolis ligada");
  expect(read("legalName", "", "Romantize Ltda")).toBe("razão social de vazio para Romantize Ltda");
});

test("what is missing is grouped by the page that fills it in, and names each size", () => {
  const calma = { productId: "1", product: "Calma" };
  expect(
    groupMissing([
      { area: "company", field: "cnpj" },
      { area: "company", field: "city" },
      { area: "shipping", field: "originCep" },
      { area: "product", ...calma, size: "100 g", gaps: ["price", "package"] },
      { area: "stock", ...calma, size: "100 g", gaps: ["stock"] },
      { area: "stock", ...calma, size: "170 g", gaps: ["stock"] },
    ]),
  ).toEqual([
    { path: "/admin/empresa", title: "Empresa", missing: "CNPJ, cidade" },
    { path: "/admin/envio", title: "Envio", missing: "CEP de origem" },
    { path: "/admin/produtos/1", title: "Calma", missing: "preço, peso e medidas (100 g)" },
    { path: "/admin/estoque", title: "Estoque", missing: "Calma 100 g, Calma 170 g" },
  ]);
});

test("collections, banners and long texts have sentences of their own", () => {
  const change = (field: string, from: string | number | boolean | null, to: typeof from) => ({ field, from, to });
  expect(describeChange(change("created", null, true), "collection")).toBe("coleção criada");
  expect(describeChange(change("homeWide", "a", "b"), "collection")).toBe("foto da página inicial no computador trocada");
  expect(describeChange(change("tall", "a", null), "banner")).toBe("foto no celular removida");
  expect(describeChange(change("description", "", "Um texto longo"))).toBe("descrição alterada");
  expect(describeChange(change("photos", 1, 3))).toBe("mais fotos: de 1 para 3");
  expect(describeChange(change("photos", 3, 3))).toBe("mais fotos: alteradas");
  expect(describeChange(change("collection", "Natal", "Mães"))).toBe("coleção de Natal para Mães");
  const entry = { at: "", by: "", changes: [] };
  expect(logTitle({ ...entry, area: "collection", subject: "" })).toBe("Coleções");
  expect(logTitle({ ...entry, area: "banner", subject: "Nossa história" })).toBe("Página inicial: Nossa história");
});

test("a refused field says how to fix it", () => {
  expect(fieldMessage("sizes.0.price", "invalid")).toBe("Use um preço como 69,90.");
  expect(fieldMessage("sizes.1.photo", "required")).toBe("Escolha uma foto.");
  expect(fieldMessage("name", "duplicate")).toBe("Já existe uma coleção com este nome.");
  expect(fieldMessage("name", undefined)).toBeUndefined();
});

test("each refused session has its page", () => {
  expect(loginPageFor(new ApiError(401, "signed_out"))).toBe("/admin/entrar");
  expect(loginPageFor(new ApiError(403, "second_step_required"))).toBe("/admin/entrar");
  expect(loginPageFor(new ApiError(403, "second_step_setup_required"))).toBe("/admin/duas-etapas");
  expect(loginPageFor(new ApiError(500, "internal_error"))).toBeNull();
  expect(errorMessage(new ApiError(429, "unknown"))).toContain("Muitas tentativas");
  expect(errorMessage(new Error("x"))).toBe("Algo deu errado. Tente de novo.");
});

test("the history says what was done", () => {
  expect(logTitle({ area: "order", subject: "1001", at: "", by: "", changes: [] })).toBe("Pedido 1001");
  expect(describeChange({ field: "sent", from: null, to: "AA1" }, "order")).toBe("enviado: AA1");
  expect(describeChange({ field: "sent", from: "", to: "AA1" }, "order")).toBe("envio corrigido: AA1");
  expect(describeChange({ field: "delivered", from: true, to: false }, "order")).toBe("entrega desfeita");
  expect(logTitle({ area: "sale", subject: "deal_88", at: "", by: "", changes: [] })).toBe("Venda deal_88");
  expect(describeChange({ field: "received", from: false, to: true }, "sale")).toBe("marcou o pagamento como recebido");
  expect(describeChange({ field: "gaveUp", from: null, to: "2026-12-20" }, "order")).toBe("cancelamento pedido pelo cliente em 20/12/2026");
  expect(describeChange({ field: "gaveUp", from: true, to: false }, "order")).toBe("o cliente vai ficar com o pedido");
  expect(describeChange({ field: "shippingByCustomer", from: null, to: 1890 }, "order")).toBe("frete da entrega por conta do cliente: R$ 18,90");
  expect(describeChange({ field: "returnByCustomer", from: null, to: 0 }, "order")).toBe("frete da volta pago pelo cliente, por fora");
});
