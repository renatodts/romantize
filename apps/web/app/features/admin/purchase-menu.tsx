import { type BoardCard, type BoardColumn, messageKind, messageLink } from "@romantize/core";
import {
  Ban,
  Check,
  CircleX,
  ClipboardList,
  Copy,
  FileCheck,
  FileX,
  Package,
  Pencil,
  PencilLine,
  Truck,
  Undo2,
  UserPen,
} from "lucide-react";
import type { MenuItem } from "./card-menu";
import { type Act, type Move, moveOf, movesOf, othersOf, type Panel } from "./card-words";
import { copyText } from "./send-button";

const icons: Partial<Record<BoardColumn, typeof Ban>> = { paid: ClipboardList, preparing: Package, sent: Truck, done: Check, canceling: CircleX };

/** What a menu does with a purchase: a step at once, or the dialog where it is asked. */
export interface Tools {
  open: (panel: Panel) => void;
  act: (act: Act) => void;
  /** Opens the form of a sale. */
  edit?: () => void;
}

function moveItem(move: Move, { open, act }: Tools): MenuItem {
  const { to, verdict, title, detail, panel, act: name } = move;
  const Icon = verdict === "refused" ? Ban : title.startsWith("Voltar") ? Undo2 : (icons[to] ?? Check);
  return {
    key: to,
    icon: <Icon />,
    title,
    detail,
    off: verdict === "refused",
    danger: to === "canceling" && verdict !== "refused",
    onSelect: () => (panel ? open(panel) : name && act(name)),
  };
}

/** The other columns, and what going to each one does. */
export const moveItems = (card: BoardCard, tools: Tools) => movesOf(card).map((move) => moveItem(move, tools));

/** Everything else that fits, with "Cancelamento" at the end. */
export function menuItems(card: BoardCard, tools: Tools): MenuItem[] {
  const items = moveItems(card, tools);
  const kind = messageKind(card);
  // A tracking link is in its message, and the menu has only what asks for something.
  const link = kind === "sent" ? null : messageLink(card, kind);
  if (card.kind === "sale") {
    if (card.state === "waiting" && !card.erased) {
      items.push({ key: "fill", icon: <UserPen />, title: "Preencher pelo cliente", detail: "Abre a página da venda", href: card.link });
    }
    if (card.can.edit) items.push({ key: "edit", icon: <Pencil />, title: "Editar venda", detail: "Velas, valores e entrega", onSelect: tools.edit });
  } else {
    if (othersOf(card).includes("correct")) {
      items.push({ key: "correct", icon: <PencilLine />, title: "Corrigir o envio", detail: "Transportadora e código", onSelect: () => tools.open("correct") });
    }
    if (card.invoiceIssued !== null) {
      const issued = !card.invoiceIssued;
      items.push({
        key: "invoice",
        icon: issued ? <FileCheck /> : <FileX />,
        title: issued ? "Marcar nota emitida" : "Desmarcar nota emitida",
        detail: "Muda na hora",
        onSelect: () => tools.act(issued ? "invoice" : "uninvoice"),
      });
    }
    if (card.address.length > 0) {
      items.push({
        key: "address",
        icon: <Copy />,
        title: "Copiar endereço",
        detail: "Para colar onde precisar",
        onSelect: () => void copyText(card.address.join("\n"), "Endereço copiado."),
      });
    }
  }
  if (link) {
    items.push({ key: "link", icon: <Copy />, title: "Copiar o link", detail: "Para mandar do seu jeito", onSelect: () => void copyText(link, "Link copiado.") });
  }
  if (card.column !== "canceling" || (card.kind === "order" && card.askedAt)) {
    const cancel = moveOf(card, "canceling");
    if (cancel.verdict !== "refused" || card.kind === "sale") items.push(moveItem(cancel, tools));
  }
  return items;
}
