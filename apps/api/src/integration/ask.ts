import type { Database } from "../database.ts";
import { codeOf } from "../store/outside.ts";
import type { Crm, CrmAnswer } from "../store/store.ts";
import { noteMessage } from "./messages.ts";
import type { Integration } from "./settings.ts";
import { sign } from "./signature.ts";

/** superbaileys answers in 15 seconds, and the page waits 20. */
const answerTime = 16_000;

/** superbaileys, to be asked for something. Each time is listed in "Integração", without what it said. */
export function crmAt(database: Database, { url, key }: NonNullable<Integration["send"]>, waits = answerTime): Crm {
  return {
    host: new URL(url).host,
    async ask({ type, id, at, data, wrong }) {
      const messageId = `${type.split(".")[0]}_${id}`;
      const answer = await send(messageId, JSON.stringify({ type, timestamp: at.toISOString(), data }));
      const { status, body } = answer;
      const code = status === 200 ? wrong(body) : codeOf(body?.error);
      const problem = status === 0 ? "sem resposta" : `resposta ${status}${code && `: ${code}`}`;
      const isGood = status === 200 && !code;
      const note = { direction: "out" as const, id: messageId, type, subject: id };
      await noteMessage(database, { ...note, ...(isGood ? { result: "sent" } : { result: "failed", problem }) }).catch(
        (error: Error) => console.error("a request to the CRM was not listed:", error.name),
      );
      return answer;
    },
  };

  async function send(id: string, body: string): Promise<CrmAnswer> {
    const timestamp = String(Math.floor(Date.now() / 1000));
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "webhook-id": id,
          "webhook-timestamp": timestamp,
          "webhook-signature": sign(key, id, timestamp, body),
        },
        body,
        // Another address would get the customers' data.
        redirect: "manual",
        signal: AbortSignal.timeout(waits),
      });
      const text = await response.text();
      const said = parse(text);
      // Of a 200 that was cut, or that something on the way wrote, nothing is known.
      return response.status === 200 && text && !said ? { status: 0, body: null } : { status: response.status, body: said };
    } catch {
      return { status: 0, body: null };
    }
  }
}

/** Null when it is not an object of JSON. */
function parse(text: string) {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
