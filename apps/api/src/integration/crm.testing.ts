import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { Webhook } from "standardwebhooks";

export const sendSecret = `whsec_${Buffer.from("the key that the store signs with").toString("base64")}`;
export const feedKey = "what-the-store-shows-to-read-again";

export interface Received {
  id: string;
  type: string;
  data: Record<string, unknown>;
}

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
    answer: 200 as number | ((message: Received) => number),
    headers: {} as Record<string, string>,
    /** What each page of the changes has, by its `after`. Text goes as it is. */
    pages: {} as Record<string, unknown>,
    url: "",
    feedUrl: "",
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
  const signed = (headers: IncomingHttpHeaders, body: string) =>
    new Webhook(sendSecret).verify(body, headers as Record<string, string>) as { type: string; data: Received["data"] };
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
    const { type, data } = signed(request.headers, body);
    const message = { id: String(request.headers["webhook-id"]), type, data };
    received.push(message);
    const status = typeof crm.answer === "function" ? crm.answer(message) : crm.answer;
    if (status === 0) return void request.socket.destroy();
    response.writeHead(status, crm.headers).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  crm.url = `${base}/orders`;
  crm.feedUrl = `${base}/feed`;
  return crm;
}
