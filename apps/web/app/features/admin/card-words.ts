import {
  type BoardCard,
  type BoardColumn,
  type BoardOrder,
  type BoardSale,
  boardColumns,
  formatPhone,
  formatPrice,
  type ListFilter,
  messageKind,
  type OrderStage,
} from "@romantize/core";
import { requestLine } from "./new-sale-words.ts";
import { saleTotal } from "./sale-words.ts";

export const columnNames: Record<BoardColumn, string> = {
  customer: "Aguardando cliente",
  paid: "A preparar",
  preparing: "Em preparo",
  sent: "Enviado",
  done: "Concluído",
  canceling: "Cancelamento",
};

export const columnHints: Record<BoardColumn, string> = {
  customer: "Completar ou pagar",
  paid: "Pagos",
  preparing: "Montar e postar",
  sent: "A caminho",
  done: "Últimos 7 dias",
  canceling: "Decidir e devolver",
};

export const emptyColumns: Record<BoardColumn, string> = {
  customer: "Ninguém está completando ou pagando.",
  paid: "Nada para preparar.",
  preparing: "Nada em preparo.",
  sent: "Nada a caminho.",
  done: "Nada entregue nos últimos 7 dias.",
  canceling: "Nada em cancelamento.",
};

export const filterNames: Record<ListFilter, string> = {
  all: "Todos",
  problem: "Com problema",
  site: "Do site",
  crm: "Do CRM",
  pickup: "Retirada",
  todo: "Para cuidar",
  done: "Concluídos",
  canceled: "Cancelados",
  unpaid: "Sem pagamento",
};

/** What each part of the dialog of an order is for. */
export type OrderPanel =
  | "pay"
  | "expired"
  | "received"
  | "prepare"
  | "send"
  | "collect"
  | "track"
  | "correct"
  | "delivered"
  | "returned"
  | "undelivered"
  | "solve"
  | "done"
  | "decide"
  | "cancel"
  | "refund"
  | "parcel"
  | "message"
  | "over";

export type SalePanel = "same" | "asked" | "lose" | "complete" | "message" | "received" | "resolve" | "refund" | "over";
export type Panel = OrderPanel | SalePanel;

const zone = { timeZone: "America/Sao_Paulo" } as const;
const dayOf = (at: Date) => new Intl.DateTimeFormat("en-CA", zone).format(at);
export const timeOf = (at: Date) => new Intl.DateTimeFormat("pt-BR", { ...zone, hour: "2-digit", minute: "2-digit" }).format(at);

/** `24/12`, from `2026-12-24`. */
export const shortDay = (day: string) => day.split("-").slice(1).reverse().join("/");

/** `hoje`, `ontem` or `em 19/12`. */
export function whenDay(at: string, now: Date) {
  const day = dayOf(new Date(at));
  if (day === dayOf(now)) return "hoje";
  if (day === dayOf(new Date(now.getTime() - 86_400_000))) return "ontem";
  return `em ${shortDay(day)}`;
}

/** `hoje, 09:12`, `ontem, 18:40` or `19/12, 10:00`. */
export const whenTime = (at: string, now: Date) => `${whenDay(at, now).replace("em ", "")}, ${timeOf(new Date(at))}`;

/** How long is left to pay: `42 min`, or `1 h 05`. */
function timeLeft(until: string, now: Date) {
  const minutes = Math.ceil((new Date(until).getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return null;
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

export type LineIcon = "clock" | "user" | "calendar" | "store" | "tag" | "truck" | "check" | "alert" | "off" | "card" | "send";

export interface Line {
  icon: LineIcon;
  text: string;
  /** Something is wrong, or late. */
  bad: boolean;
}

const line = (icon: LineIcon, text: string): Line => ({ icon, text, bad: false });
const bad = (text: string): Line => ({ icon: "alert", text, bad: true });

/** The money of a purchase that has to go back, or went. */
export const refundText = (card: BoardCard) => formatPrice(card.kind === "sale" ? saleTotal(card) : (card.refundCents ?? 0));

function saleLine(sale: BoardSale, now: Date): Line {
  if (sale.problem === "refund_due") return bad(`Venda perdida. Falta devolver ${refundText(sale)}`);
  if (sale.state === "canceled") return line("off", "Perdida no CRM");
  if (sale.typed) return bad("O CRM tem outro contato");
  if (sale.request) {
    const { text, bad: isBad } = requestLine(sale.request);
    return isBad ? bad(text) : line(sale.request.state === "told" ? "off" : "clock", text);
  }
  if (sale.problem === "sold_out") return bad("Faltam velas no estoque");
  if (sale.problem === "not_for_sale") return bad("Uma vela saiu do site");
  if (sale.problem === "link_expired") return bad("O link venceu");
  if (sale.erased) return line("off", "Dados do cliente apagados");
  if (sale.completes) return line("clock", "Criando o pedido pago");
  if (sale.received) return line("user", "Já paga, faltam os dados");
  if (sale.linkSentAt) return line("send", `Link enviado ${whenTime(sale.linkSentAt, now)}`);
  return line("user", "Falta completar");
}

const labelIs = ({ shipment }: BoardOrder, ...statuses: string[]) => shipment !== null && statuses.includes(shipment.status);
export const hasReadyLabel = (order: BoardOrder) => labelIs(order, "ready") && !order.shipment?.canceling && !order.shipment?.byHand;

function preparingLine(order: BoardOrder): Line {
  const { stage, pickup, dueDay, late, shipment, invoiceIssued } = order;
  if (order.stockShort) return bad("Faltaram velas no estoque");
  if (shipment?.problem) return bad("A etiqueta foi recusada");
  if (hasReadyLabel(order)) return line("tag", "Etiqueta pronta. Ao postar, muda sozinho");
  if (late && dueDay) return bad(`${pickup ? "Retirada atrasada" : "Atrasado"}, era até ${shortDay(dueDay)}`);
  if (pickup) return line("store", stage === "paid" && dueDay ? `Retirada, até ${shortDay(dueDay)}` : "Retirada");
  if (stage === "paid") return line("calendar", dueDay ? `Enviar até ${shortDay(dueDay)}` : "Pago");
  const invoice = invoiceIssued ? "com nota" : "sem nota";
  return line("calendar", dueDay ? `Até ${shortDay(dueDay)} · ${invoice}` : `Em preparo · ${invoice}`);
}

function orderLine(order: BoardOrder, now: Date): Line {
  const { status, stage, askedAt, wasSent } = order;
  if (askedAt) return bad(`Pediu para cancelar ${whenDay(askedAt, now)}${wasSent ? "" : ". Não envie"}`);
  if (order.refundByHand) return bad(`Cancelado. Falta devolver ${refundText(order)}`);
  if (order.parcelOut) {
    return bad(labelIs(order, "buying", "ready") ? "Cancelado. Não poste: a etiqueta ainda vale" : "Cancelado. O pacote não voltou");
  }
  if (order.refundLate) return bad("Cancelado. A devolução está demorando");
  if (status === "canceled") return line("off", "Cancelado");
  if (status === "expired") return line("off", "Não foi pago a tempo");
  if (status === "awaiting_payment") {
    if (order.checking) return line("card", "Cartão em análise");
    const left = timeLeft(order.expiresAt, now);
    return line("clock", left ? `Falta pagar: ${left}` : "O tempo para pagar acabou");
  }
  if (stage === "undelivered") return bad("Entrega não realizada");
  const isHere = stage === "paid" || stage === "preparing";
  // Before anything else: the parcel could still go with it.
  if (isHere && order.shipment?.canceling) return bad("Etiqueta em cancelamento. Não poste com ela");
  if (order.sale?.changed) return bad("A venda mudou no CRM");
  if (isHere) return preparingLine(order);
  if (stage === "sent") return line("truck", order.shipment?.byHand === false ? "A caminho, com rastreio" : "Sem rastreio automático");
  const day = order.deliveredAt ? ` em ${shortDay(dayOf(new Date(order.deliveredAt)))}` : "";
  return line("check", `${order.pickup ? "Retirado" : "Entregue"}${day}`);
}

/** The line of a card that says how the purchase is. */
export const statusOf = (card: BoardCard, now: Date) => (card.kind === "sale" ? saleLine(card, now) : orderLine(card, now));

/** What a card says of its last message, when it went by the CRM. */
export const troubles: Record<NonNullable<BoardCard["crmTrouble"]>, string> = {
  failed: "A última mensagem não saiu",
  unsure: "Não sabemos se a mensagem saiu",
};

/** Whether a card is drawn as one that needs someone to look at it. */
export const isRed = (card: BoardCard) => card.alert || card.column === "canceling";

/** How to reach a customer, as the card shows it. */
export const contactText = ({ whatsapp, email }: BoardCard) => (whatsapp ? formatPhone(whatsapp) : email);

export const cardName = (card: BoardCard) =>
  card.name || (card.kind === "sale" && card.erased ? "Dados apagados" : "Cliente sem nome");

/** What changes an order at once. Each one has another that takes it back. */
export type Act = "prepare" | "unprepare" | "invoice" | "uninvoice" | "check" | "uncheck";

interface Doing {
  step: "preparing" | "invoice" | "checked";
  body: object | ((order: BoardOrder, isUndo: boolean) => object);
  done: string;
  undo: Act;
}

/** Taking it back is only for an order that nobody went on with. */
const invoicing = (issued: boolean) => (order: BoardOrder, isUndo: boolean) => (isUndo ? { issued, stage: order.stage } : { issued });

/** With the version that was on the page, because a newer one may have something else to look at. */
const checking = (checked: boolean) => (order: BoardOrder) => ({ checked, version: order.sale?.version });

export const doings: Record<Act, Doing> = {
  prepare: { step: "preparing", body: { started: true }, done: "Pedido em preparo.", undo: "unprepare" },
  unprepare: { step: "preparing", body: { started: false }, done: `Pedido de volta em “${columnNames.paid}”.`, undo: "prepare" },
  invoice: { step: "invoice", body: invoicing(true), done: "Nota marcada como emitida.", undo: "uninvoice" },
  uninvoice: { step: "invoice", body: invoicing(false), done: "Nota marcada como não emitida.", undo: "invoice" },
  check: { step: "checked", body: checking(true), done: "Mudança conferida.", undo: "uncheck" },
  uncheck: { step: "checked", body: checking(false), done: "A mudança voltou para conferir.", undo: "check" },
};

export type Main =
  /** Opens the message that takes the customer to what is missing. */
  | { does: "write"; label: string; panel: Panel }
  /** Changes at once. */
  | { does: "act"; label: string; act: Act }
  | { does: "open"; label: string; panel: Panel };

const open = (label: string, panel: Panel): Main => ({ does: "open", label, panel });

function orderMain(order: BoardOrder): Main | null {
  const { status, stage, pickup } = order;
  if (order.askedAt) return open("Decidir", "decide");
  if (order.refundByHand) return open("Já devolvi", "refund");
  if (order.parcelOut) return labelIs(order, "buying", "ready") ? null : open("Pacote voltou", "parcel");
  if (status === "awaiting_payment") return order.payLink ? { does: "write", label: "Lembrar", panel: "pay" } : null;
  if (status === "expired") return order.column ? { does: "write", label: "Escrever", panel: "expired" } : null;
  // While a label is being canceled, that is what the card tells first.
  if (order.sale?.changed && stage !== "undelivered" && !order.shipment?.canceling) return { does: "act", label: "Já conferi", act: "check" };
  if (stage === "paid") return { does: "act", label: "Preparar", act: "prepare" };
  if (stage === "preparing") {
    if (pickup) return open("Já retirou", "collect");
    if (order.shipment?.canceling) return null;
    return hasReadyLabel(order) ? open("Imprimir", "send") : open("Enviar", "send");
  }
  if (stage === "sent") return order.shipment?.byHand === false ? null : open("Já chegou", "delivered");
  return stage === "undelivered" ? open("Resolver", "solve") : null;
}

/** The next step of a purchase, which is its only big button. Null when there is nothing for the team to do. */
export function mainOf(card: BoardCard): Main | null {
  if (card.kind === "order") return orderMain(card);
  if (card.problem === "refund_due") return open("Já devolvi", "refund");
  if (card.state !== "waiting" || card.erased) return null;
  if (card.typed) return open("Conferir", "same");
  if (card.request) return card.request.state === "refused" ? open("Ver por quê", "asked") : null;
  if (card.completes) return null;
  if (card.problem) return open("Resolver", "resolve");
  if (!card.whatsapp && !card.email) return open("Enviar link", "complete");
  return { does: "write", label: card.whatsapp ? "Enviar link" : "Enviar por email", panel: "complete" };
}

/** What the dialog shows when it is opened without a step. */
export function panelOf(card: BoardCard): Panel {
  if (card.kind === "sale") {
    if (card.problem === "refund_due") return "refund";
    if (card.state === "canceled") return "over";
    if (card.typed) return "same";
    if (card.request) return "asked";
    return card.problem ? "resolve" : "complete";
  }
  if (card.askedAt) return "decide";
  if (card.refundByHand) return "refund";
  if (card.parcelOut) return "parcel";
  if (card.status === "canceled") return "over";
  if (card.status === "expired") return "expired";
  if (card.status === "awaiting_payment") return "pay";
  const panels: Record<OrderStage, OrderPanel> = {
    paid: "prepare",
    preparing: card.pickup ? "collect" : "send",
    sent: "track",
    undelivered: "solve",
    delivered: "done",
  };
  return panels[card.stage ?? "paid"];
}

/**
 * The steps that the dialog offers beside the one it opens on, and that no move leads to. A parcel that is on its
 * way goes on, whatever its customer asked.
 */
export function othersOf(card: BoardCard): Panel[] {
  // Its link still holds while the CRM does not answer.
  if (card.kind === "sale") return card.request && card.request.state !== "told" && !card.typed && !card.problem && card.state === "waiting" ? ["complete"] : [];
  const { stage, askedAt, pickup } = card;
  if (card.refundByHand && card.parcelOut && !labelIs(card, "buying", "ready")) return ["parcel"];
  if (!askedAt) return stage === "sent" ? ["correct"] : [];
  if (stage === "sent") return ["delivered", "returned", "correct"];
  if (stage === "undelivered") return ["delivered", "returned"];
  if (stage === "delivered") return ["undelivered"];
  return pickup ? ["collect"] : ["send"];
}

/** Where the message that fits a purchase is written: the step that waits for the customer, or one of its own. */
export function writePanelOf(card: BoardCard): Panel {
  const panels: Partial<Record<ReturnType<typeof messageKind>, Panel>> = { link: "complete", pay: "pay", expired: "expired" };
  return panels[messageKind(card)] ?? "message";
}

/** Whether a step still fits the purchase. One that somebody else did meanwhile does not. */
export const isPanelFor = (card: BoardCard, panel: Panel) =>
  panel === panelOf(card) ||
  (panel === "message" && writePanelOf(card) === "message" && Boolean(card.whatsapp || card.email)) || othersOf(card).includes(panel) || boardColumns.some((column) => moveOf(card, column).panel === panel);

export interface Move {
  to: BoardColumn;
  /** `now`: it happens at once. `opens`: a step of the dialog asks first. `refused`: it does not fit. */
  verdict: "now" | "opens" | "refused";
  title: string;
  detail: string;
  /** What opens, when something does. */
  panel?: Panel;
  /** What happens, when it is at once. */
  act?: Act;
}

const stageColumns: Record<OrderStage, BoardColumn> = {
  paid: "paid",
  preparing: "preparing",
  sent: "sent",
  undelivered: "sent",
  delivered: "done",
};

/** Where an order was before it was delivered. */
const beforeDelivery = (order: BoardOrder): BoardColumn => (order.pickup ? (order.prepared ? "preparing" : "paid") : "sent");

type Verdict = Omit<Move, "to" | "title"> & { title?: string };
const refused = (detail: string): Verdict => ({ verdict: "refused", detail });
const opens = (panel: Panel, detail: string, title?: string): Verdict => ({ verdict: "opens", panel, detail, title });

/** The CRM was asked something about it, and that has no end yet. */
const isAsking = ({ request }: BoardSale) => request !== null && request.state !== "refused";

function saleMove(sale: BoardSale, to: BoardColumn): Verdict {
  if (sale.state === "canceled") return refused("A venda foi perdida no CRM.");
  if (to === "canceling") {
    if (sale.can.lose) return opens("lose", "Pergunta antes de marcar.", "O cliente desistiu…");
    return refused(isAsking(sale) ? "O CRM ainda não respondeu." : "Para desistir da venda, dê ela como perdida no CRM.");
  }
  if (to !== "paid") return refused("Só depois de completar e pagar.");
  if (sale.erased) return refused("Os dados do cliente foram apagados.");
  if (isAsking(sale)) return refused("O CRM ainda não respondeu.");
  if (sale.received) return refused("Falta o cliente completar os dados.");
  return opens("received", "Pergunta se o dinheiro já entrou.");
}

function orderMove(order: BoardOrder, to: BoardColumn): Verdict {
  const { status, stage, pickup } = order;
  if (to === order.column && to !== "canceling") return refused("Já está aqui.");
  if (status === "canceled") return refused("O pedido foi cancelado.");
  if (status === "expired") return refused("O pedido não foi pago a tempo.");
  if (to === "canceling") return opens("cancel", "Abre as opções. Nada muda ainda.", "Cancelamento");
  if (status === "awaiting_payment") {
    if (to !== "paid") return refused("Só depois de pago.");
    if (order.checking) return refused("O cartão está em análise.");
    return order.sale ? opens("received", "Pergunta se o dinheiro já entrou.") : refused("O pagamento é confirmado sozinho.");
  }
  if (order.askedAt) {
    if (to !== stageColumns[stage ?? "paid"]) return refused("O cliente pediu para cancelar.");
    return opens("decide", "O cliente vai ficar com o pedido.", `Voltar para ${columnNames[to]}`);
  }
  if (to === "customer") return refused("Este pedido já foi pago.");
  if (stage === "delivered") {
    if (to !== beforeDelivery(order)) return refused(pickup ? "O pedido já foi retirado." : "O pedido já foi entregue.");
    return opens("undelivered", pickup ? "Desfaz a retirada." : "Desfaz a entrega.", `Voltar para ${columnNames[to]}`);
  }
  if (stage === "sent" || stage === "undelivered") {
    if (to === "done") return opens("delivered", "Confirma que o cliente recebeu.");
    if (to === "preparing") return opens("returned", "Confirma que o pacote voltou.", "Voltar para Em preparo");
    return refused("O pacote já saiu.");
  }
  if (to === "preparing") return { verdict: "now", act: "prepare", detail: "Muda na hora." };
  if (to === "paid") {
    if (order.shipment) return refused("Cancele a etiqueta antes.");
    return { verdict: "now", act: "unprepare", detail: "Muda na hora.", title: `Voltar para ${columnNames.paid}` };
  }
  if (to === "sent") return pickup ? refused("É retirada: vai direto para Concluído.") : opens("send", "Abre a etiqueta ou o código.");
  return pickup ? opens("collect", "Confirma que o cliente retirou.") : refused("Só depois de enviado.");
}

/** What happens when a purchase is taken to another column. */
export function moveOf(card: BoardCard, to: BoardColumn): Move {
  const verdict = card.kind === "sale" ? saleMove(card, to) : orderMove(card, to);
  const title = verdict.verdict === "refused" ? columnNames[to] : `Mover para ${columnNames[to]}`;
  return { to, ...verdict, title: verdict.title ?? title };
}

/** What a column says while a card is over the board, before it is let go. */
export interface Drop {
  verdict: Move["verdict"];
  title: string;
  detail: string;
}

const opening: Partial<Record<Panel, [title: string, detail: string]>> = {
  send: ["Abre o envio", "Etiqueta ou código de rastreio."],
  lose: ["O cliente desistiu?", "Nada muda ao soltar."],
  cancel: ["Abre o cancelamento", "Nada é cancelado ao soltar."],
  received: ["Abre o pagamento", "O dinheiro já entrou?"],
  collect: ["Pede confirmação", "O cliente já retirou?"],
  delivered: ["Pede confirmação", "O pedido foi entregue?"],
  returned: ["Pede confirmação", "O pacote voltou?"],
  decide: ["Pede confirmação", "O cliente vai ficar com o pedido?"],
};

function refusedTitle(card: BoardCard, to: BoardColumn) {
  if (card.kind === "sale" ? card.state === "canceled" : card.askedAt || card.status === "canceled" || card.status === "expired") return "Não dá";
  if (to === "canceling") return "Não por aqui";
  return boardColumns.indexOf(to) < boardColumns.indexOf(card.column ?? "customer") ? "Não volta" : "Ainda não";
}

export function dropOf(card: BoardCard, to: BoardColumn): Drop {
  const { verdict, act, panel, detail } = moveOf(card, to);
  if (verdict === "now") {
    return { verdict, title: "Solte aqui", detail: act === "prepare" ? "Começa o preparo na hora." : "Desfaz o preparo na hora." };
  }
  if (verdict === "refused") return { verdict, title: refusedTitle(card, to), detail };
  if (panel === "undelivered") {
    return { verdict, title: "Pede confirmação", detail: `Desfazer a ${card.kind === "order" && card.pickup ? "retirada" : "entrega"}?` };
  }
  const [title, words] = (panel && opening[panel]) ?? ["Pede confirmação", detail];
  return { verdict, title, detail: words };
}

/** The destinations to offer, the ones that fit first. "Cancelamento" is told apart, and nothing goes back to the customer. */
export function movesOf(card: BoardCard): Move[] {
  const from = card.column ?? (card.kind === "order" && card.stage ? stageColumns[card.stage] : null);
  const moves = boardColumns.filter((to) => to !== from && to !== "customer" && to !== "canceling").map((to) => moveOf(card, to));
  const fits = (move: Move) => move.verdict !== "refused";
  return [...moves.filter(fits), ...moves.filter((move) => !fits(move))];
}

/** The orders that were paid between two answers of the board. */
export function newlyPaid(before: BoardCard[], after: BoardCard[]) {
  const wasPaid = new Set(before.map((card) => (card.kind === "order" && card.stage ? card.number : null)));
  return after.flatMap((card) => (card.kind === "order" && card.column === "paid" && !wasPaid.has(card.number) ? [card.number] : []));
}

const needsTeam: BoardColumn[] = ["paid", "preparing", "sent"];

/** The column a phone opens on: what is being canceled, or the first where the team has something to do. */
export function firstColumn(cards: BoardCard[]): BoardColumn {
  const has = (column: BoardColumn, test: (card: BoardCard) => boolean = () => true) =>
    cards.some((card) => card.column === column && test(card));
  if (has("canceling")) return "canceling";
  return (
    needsTeam.find((column) => has(column, (card) => mainOf(card) !== null)) ?? boardColumns.find((column) => has(column)) ?? "customer"
  );
}
