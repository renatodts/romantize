import { type BoardOrder, type BoardSale, type SaleRequest, type TeamMessage, type TeamShipment, wholeText } from "@romantize/core";
import { describe, expect, test } from "vitest";
import {
  contactText,
  doings,
  dropOf,
  firstColumn,
  isPanelFor,
  mainOf,
  moveOf,
  movesOf,
  newlyPaid,
  othersOf,
  panelOf,
  shortDay,
  statusOf,
  whenTime,
  writePanelOf,
} from "./card-words.ts";
import { describeSent, heldBy, lastSent, messageOf, shortLink, whyFailed } from "./message-words.ts";

const now = new Date("2026-12-22T15:00:00Z");

const talk = { whatsappBy: "app", conversationUrl: null, crmTrouble: null } as const;
const order = (changes: Partial<BoardOrder> = {}): BoardOrder => ({
  kind: "order",
  ...talk,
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
  trackLink: null,
  emailFailedAt: null,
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
  ...talk,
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
  version: 1,
  can: { edit: false, lose: false },
  request: null,
  typed: null,
  completes: false,
  linkSentAt: null,
  crmSentAt: null,
  emailFailedAt: null,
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
  const changed = { sale: { id: "2", externalId: "deal_1", createdAt: "2026-12-21T10:00:00Z", changed: true, version: 4 } };
  for (const card of [order(changed), preparing({ ...changed, shipment: label() }), sent(changed), delivered(changed)]) {
    expect(mainOf(card)).toEqual({ does: "act", label: "Já conferi", act: "check" });
  }
  expect(button(sent({ ...changed, stage: "undelivered" }))).toBe("Resolver");
  expect(button(order({ ...changed, ...asked }))).toBe("Decidir");
  expect(button(preparing({ ...changed, shipment: label({ canceling: true }) }))).toBeNull();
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
  expect(acts.map(([, { step }]) => step)).toEqual(["preparing", "preparing", "invoice", "invoice", "checked", "checked"]);
  const { body } = doings.check;
  const invoice = doings.uninvoice.body;
  expect(typeof invoice === "function" && [invoice(sent(), false), invoice(sent(), true)]).toEqual([{ issued: false }, { issued: false, stage: "sent" }]);
  expect(typeof body === "function" && body(order({ sale: { id: "2", externalId: "deal_1", createdAt: "", changed: true, version: 4 } }), false)).toEqual({ checked: true, version: 4 });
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
      order({ sale: { id: "2", externalId: "deal_1", createdAt: "2026-12-21T10:00:00Z", changed: true, version: 4 } }),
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
    expect(verdicts(waiting({ sale: { id: "2", externalId: "deal_1", createdAt: "2026-12-21T10:00:00Z", changed: false, version: 3 } }))).toEqual(["received", no, no, no, "cancel"]);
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
    expect(messageOf(sale())).toEqual({
      kind: "link",
      link: "https://loja.test/venda/2#k",
      text: "Olá, Ana! Aqui está a sua compra na Romantize. Confira, complete os seus dados e pague por aqui:",
    });
    expect(messageOf(sale({ problem: "link_expired" }))).toMatchObject({ kind: "talk", link: null });
    expect(messageOf(waiting())).toMatchObject({
      link: "https://loja.test/pedidos/1052#k",
      text: "Olá, Bruno! Seu pedido 1052 está reservado até as 12h42. Para pagar, é só abrir este link:",
    });
    expect(messageOf(waiting({ payLink: null, checking: true })).kind).toBe("talk");
    expect(messageOf(waiting({ payLink: null, status: "expired" }))).toMatchObject({ link: null, text: expect.stringContaining("Ainda quer as velas?") });
  });
  test("starts from what fits the purchase", () => {
    const at = (card: BoardOrder | BoardSale) => messageOf(card).text;
    expect(at(sale({ received: true }))).toBe("Olá, Ana! Recebemos o seu pagamento. Complete os dados da entrega por aqui:");
    expect(at(preparing({ pickup: true }))).toBe("Olá, Bruno! Seu pedido 1052 está pronto. Qual dia e horário ficam bons para retirar?");
    expect(messageOf(sent({ trackLink: "https://loja.test/pedidos/1052#k" }))).toMatchObject({ kind: "sent", link: "https://loja.test/pedidos/1052#k" });
    expect(at(sent({ stage: "undelivered" }))).toBe("Olá, Bruno! A transportadora não conseguiu entregar o pedido 1052. Podemos conferir o endereço?");
    for (const card of [order(), preparing(), order(asked), delivered({ name: "" })]) expect(messageOf(card)).toMatchObject({ kind: "talk", link: null });
    expect(at(delivered({ name: "" }))).toBe("Olá! Sobre o seu pedido 1052 na Romantize:");
  });
  test("is written in the step that waits for the customer, or in one of its own", () => {
    expect([sale(), waiting(), order(), sale({ problem: "sold_out" })].map(writePanelOf)).toEqual(["complete", "pay", "message", "message"]);
    expect(isPanelFor(order(), "message")).toBe(true);
    expect(isPanelFor(waiting(), "message")).toBe(false);
    expect(isPanelFor(order({ whatsapp: "", email: "" }), "message")).toBe(false);
  });
  test("goes whole to WhatsApp, and is shown without the key", () => {
    expect(wholeText("Olá! ", "https://loja.test/venda/2#k")).toBe("Olá!\nhttps://loja.test/venda/2#k");
    expect(shortLink("https://loja.test/venda/2#k")).toBe("loja.test/venda/…");
  });
  test("tells how it went, and when the same one last did", () => {
    const one = { id: "m", kind: "link", channel: "email", state: "sent", at: "2026-12-22T13:32:00Z", by: "Bia", problem: "", said: "", freeAt: null } as const;
    expect((["sent", "waiting", "failed", "held", "dropped", "unsure"] as const).map((state) => describeSent({ ...one, state }))).toEqual([
      "Link enviado por email",
      "Link saindo por email",
      "Link por email não saiu",
      "Link por email não saiu: a loja em teste só escreve para a equipe",
      "Link por email não precisou sair",
      "Link por email: não sabemos se saiu",
    ]);
    expect(describeSent({ kind: "link", channel: "crm", state: "waiting" })).toBe("Link saindo por WhatsApp");
    expect(describeSent({ kind: "talk", channel: "whatsapp", state: "sent" })).toBe("Mensagem enviada por WhatsApp");
    expect(lastSent(sale(), [{ ...one, state: "failed" }, one], "link", now)).toBe("Já enviada hoje, 10:32, por email.");
    expect(lastSent(sale(), [{ ...one, state: "failed" }], "link", now)).toBeNull();
    expect(lastSent(sale(), [one], "talk", now)).toBeNull();
    const byCrm = (at: string) => sale({ crmSentAt: at });
    expect(lastSent(byCrm("2026-12-22T14:00:00Z"), [one], "link", now)).toBe("Já enviada hoje, 11:00, pelo CRM.");
    expect(lastSent(byCrm("2026-12-22T12:00:00Z"), [one], "link", now)).toBe("Já enviada hoje, 10:32, por email.");
    expect(lastSent(byCrm("2026-12-22T14:00:00Z"), [], "talk", now)).toBeNull();
    expect(statusOf(sale({ linkSentAt: one.at }), now)).toEqual({ icon: "send", text: "Link enviado hoje, 10:32", bad: false });
    expect(statusOf(sale({ linkSentAt: one.at, problem: "link_expired" }), now).text).toBe("O link venceu");
  });
  test("that did not leave by the CRM says why", () => {
    const why = (problem: string, said = "") => whyFailed({ problem, said });
    expect(why("test_number_only", "Número fora da lista.")).toBe("Número fora da lista.");
    expect(why("whatsapp_disconnected")).toBe("O WhatsApp da loja está desconectado no CRM.");
    expect(why("not_ready")).toBe("O CRM ainda não envia mensagens pela loja.");
    expect(why("busy")).toContain("Espere");
    expect(why("status_404")).toContain("resposta 404");
    for (const unknown of ["", "something_new", "constructor"]) expect(why(unknown)).toBe("O CRM não disse por quê.");
  });
  test("holds the others while nobody knows if it left, and says until when", () => {
    const last = (state: TeamMessage["state"], freeAt: string | null): TeamMessage[] => [
      { id: "m", kind: "link", channel: "crm", state, at: "2026-12-22T14:50:00Z", by: "Bia", problem: "", said: "", freeAt },
    ];
    expect(heldBy([], true, now)).toBeNull();
    expect(heldBy(last("sent", null), true, now)).toBeNull();
    // What it was about is done, so it holds nothing.
    expect(heldBy(last("unsure", null), true, now)).toBeNull();
    expect(heldBy(last("unsure", "2026-12-22T15:06:00Z"), true, now)).toMatchObject({ title: "Não sabemos se a mensagem saiu", free: false, text: expect.stringContaining("a partir das 12:06") });
    expect(heldBy(last("unsure", "2026-12-22T15:00:00Z"), true, now)).toMatchObject({ free: true, text: expect.stringContaining("Veja na conversa") });
    expect(heldBy(last("waiting", "2026-12-22T15:06:00Z"), false, now)).toMatchObject({ title: "A mensagem ainda está saindo", free: false });
    expect(heldBy(last("waiting", "2026-12-22T15:00:00Z"), false, now)).toMatchObject({ free: true, text: expect.stringContaining("Veja no CRM") });
  });
  test("goes to the WhatsApp, or to the email of who has none", () => {
    expect(contactText(sale())).toBe("(48) 99999-0010");
    expect(contactText(sale({ whatsapp: "" }))).toBe("ana@example.com");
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
  const changed = { id: "2", externalId: "deal_1", createdAt: "2026-12-21T10:00:00Z", changed: true, version: 4 };
  for (const problem of [{ sale: changed }, { stockShort: true }]) {
    expect(statusOf(preparing({ shipment: label({ canceling: true }), ...problem }), new Date())).toMatchObject({
      text: "Etiqueta em cancelamento. Não poste com ela",
    });
  }
});

describe("a sale while something is asked of the CRM", () => {
  const request = (changes: Partial<SaleRequest> = {}): SaleRequest => ({ id: "r", kind: "change", state: "asking", inDoubt: false, problem: "", said: "", by: "Bia", createdAt: "", ...changes });
  const line = (card: BoardSale) => statusOf(card, new Date("2026-12-22T15:00:00Z"));

  test("waits, and is neither received nor given up meanwhile", () => {
    const card = sale({ request: request() });
    expect(line(card)).toMatchObject({ text: "Esperando o CRM", bad: false });
    expect([mainOf(card), panelOf(card), isPanelFor(card, "complete")]).toEqual([null, "asked", true]);
    expect([moveOf(card, "paid"), moveOf(card, "canceling")].map(({ verdict }) => verdict)).toEqual(["refused", "refused"]);
  });

  test("a refusal is red until somebody sees it, and something else can be asked", () => {
    const card = sale({ request: request({ state: "refused" }), can: { edit: true, lose: true } });
    expect(line(card)).toMatchObject({ text: "O CRM recusou a mudança", bad: true });
    expect(mainOf(card)).toMatchObject({ does: "open", panel: "asked" });
    expect(moveOf(card, "canceling")).toMatchObject({ verdict: "opens", panel: "lose" });
  });

  test("one that is about to leave only says so", () => {
    const card = sale({ request: request({ kind: "lose", state: "told" }) });
    expect(line(card)).toMatchObject({ icon: "off", text: "Saindo do quadro: perdida no CRM" });
    expect(isPanelFor(card, "complete")).toBe(false);
  });

  test("another contact comes before everything, and its link does not go", () => {
    const card = sale({ typed: { name: "Rui", whatsapp: "", email: "" }, received: true });
    expect(line(card)).toMatchObject({ text: "O CRM tem outro contato", bad: true });
    expect([mainOf(card)?.label, panelOf(card), isPanelFor(card, "complete")]).toEqual(["Conferir", "same", false]);
  });

  test("a paid order that is about to be made asks for nothing", () => {
    const card = sale({ received: true, completes: true });
    expect([line(card).text, mainOf(card)]).toEqual(["Criando o pedido pago", null]);
  });

  test("giving up asks first, and only while the CRM is asked for it", () => {
    expect(dropOf(sale({ can: { edit: true, lose: true } }), "canceling")).toMatchObject({ verdict: "opens", title: "O cliente desistiu?" });
    expect(isPanelFor(sale(), "lose")).toBe(false);
  });
});
