import { type Order, keptCosts } from "@romantize/core";
import { readSettings } from "../admin/settings.ts";
import type { Queries } from "../database.ts";
import {
  canceledEmail,
  deliveredEmail,
  gaveUpEmail,
  keptEmail,
  type CanceledWhy,
  type Letter,
  lateRefundEmail,
  paidEmail,
  receivedEmail,
  refundByHandEmail,
  returnedEmail,
  sentEmail,
  teamCanceledEmail,
  teamEmail,
  type TeamNotice,
  teamNoticeEmail,
} from "./emails.ts";
import { orderLink, readOrder } from "./orders.ts";
import { queueEmail } from "./outbox.ts";
import type { Store } from "./store.ts";

/**
 * Writes the emails about an order. Each one is called in the transaction of what it tells, and leaves once
 * however many times it is written.
 */
export async function announce(store: Store, queries: Queries, orderId: string) {
  const { order, key, whatsapp } = await readOrder(queries, orderId);
  const { company } = await readSettings(queries);
  const link = orderLink(store, { number: order.number, key });
  const letter: Letter = { order, link, storeWhatsapp: digits(company.whatsapp), customerWhatsapp: whatsapp };
  const customer = (name: string, email: Parameters<typeof queueEmail>[4]) =>
    queueEmail(queries, name, order.email, order.test, email);
  const team = async (name: string, email: Parameters<typeof queueEmail>[4]) => {
    if (company.email) await queueEmail(queries, name, company.email, order.test, email);
  };
  const notice = (what: TeamNotice, about: string) =>
    team(`${what}-team:${about}`, teamNoticeEmail(letter, what, `${store.siteUrl}/admin/pedidos/${order.number}`));
  return {
    /** Once for the order, and once more with the code when it changes from card to Pix. */
    received: () => customer(`order-received${order.pix ? "" : "-card"}:${orderId}`, receivedEmail(letter)),
    async paid(stockShort: boolean) {
      await customer(`order-paid:${orderId}`, paidEmail(letter));
      await team(`order-paid-team:${orderId}`, teamEmail(letter, stockShort));
    },
    /** Called only when what it says changed. A code that comes back after another one is told again. */
    sent: (parcel: string) => customer(`order-sent:${parcel}:${Date.now()}`, sentEmail(letter)),
    delivered: (at: Date) => customer(`order-delivered:${orderId}:${at.getTime()}`, deliveredEmail(letter)),
    /** Each time it is recorded, because the same day can be recorded again after the order was kept. */
    gaveUp: () => customer(`order-gave-up:${orderId}:${Date.now()}`, gaveUpEmail(letter)),
    /** For the team, when it was not one of them who recorded it. */
    gaveUpNotice: () => notice("gaveUp", `${orderId}:${Date.now()}`),
    kept: () => customer(`order-kept:${orderId}:${Date.now()}`, keptEmail(letter)),
    undelivered: (parcel: string) => notice("undelivered", parcel),
    parcelOut: (parcel: string) => notice("parcelOut", parcel),
    async canceled(why: CanceledWhy) {
      await customer(`order-canceled:${orderId}`, canceledEmail(letter, why));
      if (why !== "unpaid" && why !== "team") await team(`order-canceled-team:${orderId}`, teamCanceledEmail(letter, why));
    },
    returned: (paymentId: string, cents: number) =>
      // A part, and later the rest, are two emails.
      customer(`payment-returned:${paymentId}${isPart(order) ? ":part" : ""}`, returnedEmail(letter, cents)),
    refundByHand: (paymentId: string, cents: number) =>
      team(
        `refund-by-hand-team:${paymentId}`,
        refundByHandEmail(letter, cents, `${store.siteUrl}/admin/pedidos/${order.number}`),
      ),
    lateRefund: (paymentId: string, cents: number) =>
      team(`refund-late-team:${paymentId}`, lateRefundEmail(letter, cents)),
  };
}

const isPart = ({ refund }: Order) => refund !== null && keptCosts(refund.kept).length > 0;

const digits = (text: string) => text.replace(/\D/g, "");
