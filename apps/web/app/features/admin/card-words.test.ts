import type { BoardOrder, BoardSale, TeamShipment } from "@romantize/core";
import { describe, expect, test } from "vitest";
import {
  askOf,
  contactText,
  doings,
  dropOf,
  firstColumn,
  isPanelFor,
  mailUrl,
  mainOf,
  moveOf,
  movesOf,
  newlyPaid,
  othersOf,
  panelOf,
  shortDay,
  statusOf,
  whenTime,
} from "./card-words.ts";

const now = new Date("2026-12-22T15:00:00Z");

const order = (changes: Partial<BoardOrder> = {}): BoardOrder => ({
  kind: "order",
  column: "paid",
  alert: false,
  id: "1",
  number: 1052,
  test: false,
  createdAt: "2026-12-21T12:00:00Z",
  name: "Bruno Lima",
  whatsapp: "5548999990011",
  email: "bruno@example.com",
  items: [],
  totalCents: 11320,
  pickup: false,
  address: [],
  status: "paid",
  stage: "paid",
  askedAt: null,
  wasSent: false,
  parcelOut: false,
  refundByHand: false,
  refundLate: false,
  refundCents: null,
  invoiceIssued: false,
  stockShort: false,
  prepared: false,
  dueDay: "2026-12-24",
  late: false,
  deliveredAt: null,
  expiresAt: "2026-12-22T15:42:00Z",
  payLink: null,
  checking: false,
  shipment: null,
  sale: null,
  ...changes,
});
const label = (changes: Partial<TeamShipment> = {}): TeamShipment => ({
  provider: "melhor-envio",
  status: "ready",
  service: "PAC",
  tracking: "",
  priceCents: 1700,
  problem: "",
  canceling: false,
  byHand: false,
  ...changes,
});
const byHand = label({ provider: "manual", status: "posted", byHand: true });
const sale = (changes: Partial<BoardSale> = {}): BoardSale => ({
  kind: "sale",
  column: "customer",
  alert: false,
  id: "2",
  externalId: "deal_1",
  test: false,
  createdAt: "2026-12-22T10:00:00Z",
  state: "waiting",
  pending: false,
  link: "https://loja.test/venda/2#k",
  linkUntil: "2027-01-21T10:00:00Z",
  order: null,
  received: false,
  itemsCents: 13000,
  discountCents: 0,
  shippingCents: null,
  problem: null,
  name: "Ana Souza",
  whatsapp: "5548999990010",
  email: "ana@example.com",
  items: [],
  erased: false,
  ...changes,
});
const waiting = (changes: Partial<BoardOrder> = {}) =>
  order({ column: "customer", status: "awaiting_payment", stage: null, invoiceIssued: null, dueDay: null, payLink: "https://loja.test/pedidos/1052#k", ...changes });
const preparing = (changes: Partial<BoardOrder> = {}) => order({ column: "preparing", stage: "preparing", prepared: true, ...changes });
const sent = (changes: Partial<BoardOrder> = {}) =>
  order({ column: "sent", stage: "sent", prepared: true, wasSent: true, dueDay: null, shipment: label({ status: "posted" }), ...changes });
const delivered = (changes: Partial<BoardOrder> = {}) =>
  sent({ column: "done", stage: "delivered", deliveredAt: "2026-12-21T12:00:00Z", ...changes });
const canceled = (changes: Partial<BoardOrder> = {}) => order({ column: "canceling", status: "canceled", stage: null, dueDay: null, refundCents: 14000, ...changes });
const asked = { column: "canceling", askedAt: "2026-12-22T11:00:00Z" } as const;

const button = (card: BoardOrder | BoardSale) => mainOf(card)?.label ?? null;

test("each situation has one main button", () => {
  expect(button(sale())).toBe("Enviar link");
  expect(button(sale({ whatsapp: "" }))).toBe("Enviar por email");
  expect(button(sale({ problem: "link_expired" }))).toBe("Resolver");
  expect(button(sale({ problem: "sold_out" }))).toBe("Resolver");
  expect(button(sale({ state: "canceled" }))).toBeNull();
  expect(button(sale({ state: "canceled", problem: "refund_due" }))).toBe("Já devolvi");
  expect(button(waiting())).toBe("Lembrar");
  expect(button(waiting({ checking: true, payLink: null }))).toBeNull();
  expect(button(waiting({ status: "expired", payLink: null }))).toBe("Escrever");
  expect(mainOf(order())).toEqual({ does: "act", label: "Preparar", act: "prepare" });
  expect(button(preparing())).toBe("Enviar");
  expect(button(preparing({ shipment: label({ status: "buying", problem: "sem saldo" }) }))).toBe("Enviar");
  expect(button(preparing({ shipment: label() }))).toBe("Imprimir");
  expect(button(preparing({ shipment: label({ canceling: true }) }))).toBeNull();
  expect(button(preparing({ pickup: true }))).toBe("Já retirou");
  expect(button(sent())).toBeNull();
  expect(button(sent({ shipment: byHand }))).toBe("Já chegou");
  // The store's label that somebody took over is no longer followed.
  expect(button(sent({ shipment: label({ status: "posted", byHand: true }) }))).toBe("Já chegou");
  expect(button(sent({ stage: "undelivered" }))).toBe("Resolver");
  expect(button(delivered())).toBeNull();
  for (const card of [order(asked), preparing(asked), sent(asked), delivered(asked)]) expect(button(card)).toBe("Decidir");
  expect(button(canceled({ refundByHand: true, parcelOut: true }))).toBe("Já devolvi");
  expect(button(canceled({ parcelOut: true, shipment: byHand }))).toBe("Pacote voltou");
  expect(button(canceled({ parcelOut: true, shipment: label({ canceling: true }) }))).toBeNull();
  expect(button(canceled({ refundLate: true }))).toBeNull();
});

test("only starting and taking back the preparation change something without the dialog", () => {
  const cards = [sale(), waiting(), order(), preparing(), preparing({ pickup: true }), sent({ shipment: byHand }), order(asked), canceled({ refundByHand: true })];
  expect(cards.filter((card) => mainOf(card)?.does === "act")).toEqual([order()]);
  const at = (card: BoardOrder | BoardSale) =>
    (["customer", "paid", "preparing", "sent", "done", "canceling"] as const).filter((to) => moveOf(card, to).verdict === "now");
  expect(cards.map(at)).toEqual([[], [], ["preparing"], ["paid"], ["paid"], [], [], []]);
  const acts = Object.entries(doings);
  expect(acts.map(([, { step }]) => step)).toEqual(["preparing", "preparing", "invoice", "invoice"]);
  for (const [name, { undo }] of acts) expect(doings[undo].undo).toBe(name);
});

describe("the line of a card", () => {
  const text = (card: BoardOrder | BoardSale) => statusOf(card, now).text;
  test("says how the purchase is", () => {
    expect(text(sale())).toBe("Falta completar");
    expect(text(sale({ received: true }))).toBe("Já paga, faltam os dados");
    expect(text(waiting())).toBe("Falta pagar: 42 min");
    expect(text(waiting({ expiresAt: "2026-12-22T16:05:00Z" }))).toBe("Falta pagar: 1 h 05");
    expect(text(waiting({ checking: true }))).toBe("Cartão em análise");
    expect(text(order())).toBe("Enviar até 24/12");
    expect(text(order({ dueDay: null }))).toBe("Pago");
    expect(text(order({ pickup: true }))).toBe("Retirada, até 24/12");
    expect(text(preparing())).toBe("Até 24/12 · sem nota");
    expect(text(preparing({ invoiceIssued: true }))).toBe("Até 24/12 · com nota");
    expect(text(preparing({ shipment: label() }))).toBe("Etiqueta pronta. Ao postar, muda sozinho");
    expect(text(sent())).toBe("A caminho, com rastreio");
    expect(text(sent({ shipment: byHand }))).toBe("Sem rastreio automático");
    expect(text(delivered())).toBe("Entregue em 21/12");
    expect(text(delivered({ pickup: true, deliveredAt: "2026-12-19T12:00:00Z" }))).toBe("Retirado em 19/12");
  });
  test("is red for what needs someone", () => {
    const reds = [
      sale({ problem: "refund_due", state: "canceled", itemsCents: 14000 }),
      order({ late: true }),
      order({ stockShort: true }),
      order({ sale: { id: "2", externalId: "deal_1", createdAt: "2026-12-21T10:00:00Z", changed: true } }),
      preparing({ shipment: label({ canceling: true }) }),
      sent({ stage: "undelivered" }),
      order(asked),
      sent(asked),
      canceled({ refundByHand: true }),
      canceled({ parcelOut: true, shipment: byHand }),
      canceled({ parcelOut: true, shipment: label({ canceling: true }) }),
    ];
    expect(reds.map(text)).toEqual([
      "Venda perdida. Falta devolver R$ 140",
      "Atrasado, era até 24/12",
      "Faltaram velas no estoque",
      "A venda mudou no CRM",
      "Etiqueta em cancelamento. Não poste com ela",
      "Entrega não realizada",
      "Pediu para cancelar hoje. Não envie",
      "Pediu para cancelar hoje",
      "Cancelado. Falta devolver R$ 140",
      "Cancelado. O pacote não voltou",
      "Cancelado. Não poste: a etiqueta ainda vale",
    ]);
    expect(reds.every((card) => statusOf(card, now).bad)).toBe(true);
  });
});

describe("a move", () => {
  const verdicts = (card: BoardOrder | BoardSale) =>
    (["paid", "preparing", "sent", "done", "canceling"] as const).map((to) => {
      const { verdict, panel } = moveOf(card, to);
      return panel ?? verdict;
    });
  test("happens, asks or is refused, by where the purchase is", () => {
    const no = "refused";
    expect(verdicts(sale())).toEqual(["received", no, no, no, no]);
    expect(verdicts(sale({ received: true }))).toEqual([no, no, no, no, no]);
    expect(verdicts(waiting())).toEqual([no, no, no, no, "cancel"]);
    expect(verdicts(waiting({ sale: { id: "2", externalId: "deal_1", createdAt: "2026-12-21T10:00:00Z", changed: false } }))).toEqual(["received", no, no, no, "cancel"]);
    expect(verdicts(order())).toEqual([no, "now", "send", no, "cancel"]);
    expect(verdicts(order({ pickup: true }))).toEqual([no, "now", no, "collect", "cancel"]);
    expect(verdicts(preparing())).toEqual(["now", no, "send", no, "cancel"]);
    expect(verdicts(preparing({ shipment: label() }))).toEqual([no, no, "send", no, "cancel"]);
    expect(verdicts(sent())).toEqual([no, "returned", no, "delivered", "cancel"]);
    expect(verdicts(delivered())).toEqual([no, no, "undelivered", no, "cancel"]);
    expect(verdicts(delivered({ pickup: true }))).toEqual([no, "undelivered", no, no, "cancel"]);
    expect(verdicts(preparing(asked))).toEqual([no, "decide", no, no, "cancel"]);
    expect(verdicts(canceled())).toEqual([no, no, no, no, no]);
  });
  test("says why it does not fit", () => {
    expect(moveOf(waiting(), "paid")).toMatchObject({ title: "A preparar", detail: "O pagamento é confirmado sozinho." });
    expect(moveOf(order(), "customer").detail).toBe("Este pedido já foi pago.");
    expect(moveOf(preparing({ shipment: label({ canceling: true }) }), "paid")).toMatchObject({ title: "A preparar", detail: "Cancele a etiqueta antes." });
    expect(moveOf(preparing(), "done")).toMatchObject({ title: "Concluído", detail: "Só depois de enviado." });
  });
  test("is offered with the ones that fit first, and never to the column it is in", () => {
    expect(movesOf(preparing()).map(({ title }) => title)).toEqual(["Voltar para A preparar", "Mover para Enviado", "Concluído"]);
    expect(movesOf(sent()).map(({ title }) => title)).toEqual(["Voltar para Em preparo", "Mover para Concluído", "A preparar"]);
  });
});

describe("while a card is in the air", () => {
  const says = (card: BoardOrder | BoardSale, ...columns: Parameters<typeof dropOf>[1][]) => columns.map((to) => `${dropOf(card, to).title}: ${dropOf(card, to).detail}`);
  test("each column says what the drop does", () => {
    expect(says(order(), "customer", "preparing", "sent", "done", "canceling")).toEqual([
      "Não volta: Este pedido já foi pago.",
      "Solte aqui: Começa o preparo na hora.",
      "Abre o envio: Etiqueta ou código de rastreio.",
      "Ainda não: Só depois de enviado.",
      "Abre o cancelamento: Nada é cancelado ao soltar.",
    ]);
    expect(says(preparing(), "paid")).toEqual(["Solte aqui: Desfaz o preparo na hora."]);
    expect(says(preparing({ pickup: true }), "done")).toEqual(["Pede confirmação: O cliente já retirou?"]);
    expect(says(sent(), "preparing", "done")).toEqual(["Pede confirmação: O pacote voltou?", "Pede confirmação: O pedido foi entregue?"]);
    expect(says(delivered({ pickup: true }), "preparing")).toEqual(["Pede confirmação: Desfazer a retirada?"]);
    expect(says(sale(), "paid", "canceling")).toEqual([
      "Abre o pagamento: O dinheiro já entrou?",
      "Não por aqui: Para desistir da venda, dê ela como perdida no CRM.",
    ]);
    expect(says(waiting(), "paid")).toEqual(["Ainda não: O pagamento é confirmado sozinho."]);
    expect(says(preparing(asked), "sent", "preparing")).toEqual(["Não dá: O cliente pediu para cancelar.", "Pede confirmação: O cliente vai ficar com o pedido?"]);
  });
  test("has the same verdicts as the menu", () => {
    for (const card of [sale(), waiting(), order(), preparing(), sent(), delivered(), order(asked), canceled()]) {
      for (const move of movesOf(card)) expect(dropOf(card, move.to).verdict).toBe(move.verdict);
    }
  });
});

test("the dialog opens on what comes next, and leaves a step that no longer fits", () => {
  const cards = [sale(), waiting(), order(), preparing(), preparing({ pickup: true }), sent(), sent({ stage: "undelivered" }), delivered(), order(asked), canceled({ parcelOut: true })];
  expect(cards.map(panelOf)).toEqual(["complete", "pay", "prepare", "send", "collect", "track", "solve", "done", "decide", "parcel"]);
  expect(isPanelFor(order(), "send")).toBe(true);
  expect(isPanelFor(sent(), "send")).toBe(false);
  expect(isPanelFor(sent(), "correct")).toBe(true);
  expect(isPanelFor(delivered(), "delivered")).toBe(false);
  // What was on its way goes on.
  expect(othersOf(sent(asked))).toEqual(["delivered", "returned", "correct"]);
  expect(othersOf(preparing(asked))).toEqual(["send"]);
  expect(isPanelFor(canceled({ refundByHand: true, parcelOut: true, shipment: byHand }), "parcel")).toBe(true);
});

describe("a message", () => {
  test("takes the link only while it can be used", () => {
    expect(askOf(sale())).toMatchObject({ link: "https://loja.test/venda/2#k", text: expect.stringContaining("Olá, Ana!") });
    expect(askOf(sale({ problem: "link_expired" }))).toBeNull();
    expect(askOf(waiting())?.text).toBe(
      "Olá, Bruno! Seu pedido 1052 está reservado até as 12h42. Para pagar, é só abrir este link: https://loja.test/pedidos/1052#k",
    );
    expect(askOf(waiting({ payLink: null, checking: true }))).toBeNull();
    expect(askOf(waiting({ payLink: null, status: "expired" }))).toMatchObject({ link: null, text: expect.stringContaining("Ainda quer as velas?") });
    expect(askOf(order())).toBeNull();
  });
  test("goes to the WhatsApp, or to the email of who has none", () => {
    expect(contactText(sale())).toBe("(48) 99999-0010");
    expect(contactText(sale({ whatsapp: "" }))).toBe("ana@example.com");
    expect(mailUrl("a+b@x.com", { subject: "Oi & tal", text: "Um\ndois", link: null })).toBe("mailto:a%2Bb%40x.com?subject=Oi%20%26%20tal&body=Um%0Adois");
  });
});

test("tells which orders were paid since the last answer", () => {
  const before = [waiting(), order({ number: 1050 }), order({ number: 1049, ...asked })];
  const after = [order(), order({ number: 1050 }), order({ number: 1049 }), order({ number: 1053 }), waiting({ number: 1054 })];
  expect(newlyPaid(before, after)).toEqual([1052, 1053]);
});

test("a phone opens on what the team has to do", () => {
  expect(firstColumn([waiting(), order(), order(asked)])).toBe("canceling");
  expect(firstColumn([waiting(), sent(), sent({ shipment: byHand })])).toBe("sent");
  expect(firstColumn([waiting(), sent()])).toBe("customer");
  expect(firstColumn([sent()])).toBe("sent");
  expect(firstColumn([])).toBe("customer");
});

test("dates are the ones of São Paulo", () => {
  expect(shortDay("2026-12-24")).toBe("24/12");
  expect(whenTime("2026-12-22T02:30:00Z", now)).toBe("ontem, 23:30");
  expect(whenTime("2026-12-22T12:12:00Z", now)).toBe("hoje, 09:12");
  expect(whenTime("2026-12-19T12:12:00Z", now)).toBe("19/12, 09:12");
});

test("a label being canceled is told before anything else is wrong", () => {
  const changed = { id: "2", externalId: "deal_1", createdAt: "2026-12-21T10:00:00Z", changed: true };
  for (const problem of [{ sale: changed }, { stockShort: true }]) {
    expect(statusOf(preparing({ shipment: label({ canceling: true }), ...problem }), new Date())).toMatchObject({
      text: "Etiqueta em cancelamento. Não poste com ela",
    });
  }
});
