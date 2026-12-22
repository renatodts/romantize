import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { Webhook } from "standardwebhooks";

export const sendSecret = `whsec_${Buffer.from("the key that the store signs with").toString("base64")}`;
export const feedKey = "what-the-store-shows-to-read-again";

export interface Received {
  id: string;
  type: string;
  data: Record<string, unknown>;
  /** Of the body, and of its headers. */
  timestamp: string;
  sentAt: number;
}

/** A status, 0 for silence, or a status with what it says. Text goes as it is, and `cut` ends it before its end. */
export type Answered = number | { status?: number; body?: unknown; cut?: boolean };

interface Asked {
  after: string | null;
  authorization: string | undefined;
}

/** A superbaileys that answers what a test says, and checks each signature with the official library. */
export async function simulatedCrm() {
  const received: Received[] = [];
  const asked: Asked[] = [];
  const crm = {
    received,
    asked,
    /** What the next messages are answered. A function picks one for each. */
    answer: 200 as Answered | ((message: Received) => Answered | Promise<Answered>),
    headers: {} as Record<string, string>,
    /** What each page of the changes has, by its `after`. Text goes as it is. */
    pages: {} as Record<string, unknown>,
    url: "",
    feedUrl: "",
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
  const signed = (headers: IncomingHttpHeaders, body: string) =>
    new Webhook(sendSecret).verify(body, headers as Record<string, string>) as Pick<Received, "type" | "data" | "timestamp">;
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const part of request) body += part;
    const { pathname, searchParams } = new URL(request.url ?? "", "http://crm");
    if (pathname === "/feed") {
      const after = searchParams.get("after");
      asked.push({ after, authorization: request.headers.authorization });
      const page = crm.pages[after ?? ""];
      if (page === undefined) return void response.writeHead(500).end();
      return void response.writeHead(200, { "content-type": "application/json" }).end(typeof page === "string" ? page : JSON.stringify(page));
    }
    const message = { ...signed(request.headers, body), id: String(request.headers["webhook-id"]), sentAt: Number(request.headers["webhook-timestamp"]) };
    received.push(message);
    const given = typeof crm.answer === "function" ? await crm.answer(message) : crm.answer;
    const { status = 200, body: says = "", cut = false } = typeof given === "number" ? { status: given } : given;
    if (status === 0) return void request.socket.destroy();
    const text = typeof says === "string" ? says : JSON.stringify(says);
    response.writeHead(status, { ...crm.headers, ...(cut && { "content-length": String(text.length + 10) }) });
    if (!cut) return void response.end(text);
    response.write(text, () => request.socket.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  crm.url = `${base}/orders`;
  crm.feedUrl = `${base}/feed`;
  return crm;
}

/** The sales of a superbaileys: it makes one for each request, once, as the contract says. */
export function simulatedSales() {
  const there = new Map<unknown, Record<string, unknown>>();
  const does = ({ type, data }: Received, changes: object = {}) => {
    if (type === "sale.loss_requested") return { body: { applied: true } };
    const { requestId, saleId, saleVersion, contact, items, discountCents, shippingCents, received, receivedCents } = data;
    const known = there.get(requestId);
    if (known) return { body: { sale: known } };
    const typed = contact as { id: string | null };
    const sale = {
      id: saleId ?? `deal_${there.size + 1}`,
      version: Number(saleVersion ?? 0) + 1,
      requestId,
      contact: { ...typed, id: typed.id ?? "ct_9", conversationUrl: null },
      items,
      discountCents,
      ...(shippingCents !== null && { shippingCents }),
      received,
      ...(received === true && { receivedCents }),
      renewedAt: saleId ? new Date().toISOString() : null,
      linkSentAt: null,
      ...changes,
    };
    there.set(requestId, sale);
    return { body: { sale } };
  };
  return { there, does };
}
