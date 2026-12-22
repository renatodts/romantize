import type { LogEntry, TeamOrder } from "@romantize/core";
import { expect, test } from "vitest";
import { orderMoments, saleMoments } from "./purchase-history.ts";

const entry = (at: string, field: string, from: LogEntry["changes"][number]["from"], to: typeof from): LogEntry => ({
  at,
  by: "Bia",
  area: "order",
  subject: "1052",
  changes: [{ field, from, to }],
});
const order = (changes: object, history: LogEntry[] = []) =>
  ({ card: { sale: null, pickup: false, askedAt: null }, createdAt: "2026-12-20T10:00:00.000Z", paidAt: null, sentAt: null, deliveredAt: null, history, messages: [], ...changes }) as unknown as TeamOrder;
const texts = (found: TeamOrder) => orderMoments(found).map(({ text, by }) => (by ? `${text}, ${by}` : text));

test("the history has what came by itself among what the team did", () => {
  const card = { sale: { createdAt: "2026-12-20T09:00:00.1+00:00" }, pickup: false, askedAt: null };
  expect(
    texts(order({ card, paidAt: "2026-12-20T10:05:00.000Z", sentAt: "2026-12-21T10:00:00.000Z" }, [entry("2026-12-20T12:00:00.000Z", "stage", "paid", "preparing")])),
  ).toEqual(["Pacote postado", "Preparo começou, Bia", "Pagamento confirmado", "Cliente completou os dados", "Venda ganha no CRM"]);
  expect(texts(order({}))).toEqual(["Pedido feito no site"]);
});

test("what the team did is not told twice", () => {
  const times = { sentAt: "2026-12-21T10:00:00.000Z", deliveredAt: "2026-12-22T10:00:00.000Z" };
  const sent = entry("2026-12-21T10:00:00.000Z", "sent", null, "AA1");
  const undone = entry("2026-12-22T09:00:00.000Z", "delivered", true, false);
  expect(texts(order(times, [undone, sent]))).toEqual(["Pedido entregue", "Entrega desfeita, Bia", "Enviado: AA1, Bia", "Pedido feito no site"]);
});

test("a sale begins in the CRM", () => {
  expect(saleMoments({ card: { createdAt: "2026-12-20T10:00:00.000Z" }, history: [], messages: [] } as never)).toMatchObject([{ text: "Venda ganha no CRM", by: null }]);
});

test("one that was made here is told by who made it", () => {
  const history = [entry("2026-12-20T10:00:00.000Z", "created", false, true)];
  const moments = saleMoments({ card: { createdAt: "2026-12-20T10:00:00.000Z" }, history, messages: [] } as never);
  expect(moments).toMatchObject([{ text: "Venda criada no painel", by: "Bia" }]);
});

test("the link that the CRM sent is told once", () => {
  const link = { id: "m", kind: "link", channel: "crm", state: "sent", at: "2026-12-20T11:00:00.000Z", by: "Bia", problem: "", said: "", freeAt: null };
  const of = (crmSentAt: string | null, messages: object[]) =>
    saleMoments({ card: { createdAt: "2026-12-20T10:00:00.000Z", crmSentAt }, history: [], messages } as never).map(({ text }) => text);
  const won = "Venda ganha no CRM";
  expect(of("2026-12-20T11:00:09.000Z", [link])).toEqual(["Link enviado por WhatsApp", won]);
  expect(of("2026-12-20T14:00:00.000Z", [link])).toEqual(["Link enviado pelo CRM", "Link enviado por WhatsApp", won]);
  expect(of("2026-12-20T11:00:09.000Z", [{ ...link, channel: "whatsapp" }])).toHaveLength(3);
  expect(of("2026-12-20T11:00:09.000Z", [{ ...link, state: "failed" }])).toHaveLength(3);
  expect(of(null, [])).toEqual([won]);
});
