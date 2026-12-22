import { readSettings } from "../admin/settings.ts";
import type { Queries } from "../database.ts";
import {
  canceledEmail,
  type CanceledWhy,
  type Letter,
  lateRefundEmail,
  paidEmail,
  receivedEmail,
  returnedEmail,
  teamCanceledEmail,
  teamEmail,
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
  return {
    /** Once for the order, and once more with the code when it changes from card to Pix. */
    received: () => customer(`order-received${order.pix ? "" : "-card"}:${orderId}`, receivedEmail(letter)),
    async paid(stockShort: boolean) {
      await customer(`order-paid:${orderId}`, paidEmail(letter));
      await team(`order-paid-team:${orderId}`, teamEmail(letter, stockShort));
    },
    async canceled(why: CanceledWhy) {
      await customer(`order-canceled:${orderId}`, canceledEmail(letter, why));
      if (why !== "unpaid") await team(`order-canceled-team:${orderId}`, teamCanceledEmail(letter, why));
    },
    returned: (paymentId: string, cents: number) =>
      customer(`payment-returned:${paymentId}`, returnedEmail(letter, cents)),
    lateRefund: (paymentId: string, cents: number) =>
      team(`refund-late-team:${paymentId}`, lateRefundEmail(letter, cents)),
  };
}

const digits = (text: string) => text.replace(/\D/g, "");
