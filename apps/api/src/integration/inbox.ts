import type { SaleAnswer } from "@romantize/core";
import { changeMessage } from "../store/crm-messages.ts";
import { record } from "../store/outside.ts";
import { takeSale, WrongField } from "../store/sales.ts";
import type { Store } from "../store/store.ts";
import { takeContact } from "./contacts.ts";
import { type Message, noteMessage, readMessage } from "./messages.ts";

export interface Taken {
  applied: boolean;
  sale?: SaleAnswer;
}

/**
 * Takes one message of superbaileys, whichever way it came. Taking it again, or taking an older one, changes
 * nothing. Throws a `WrongField` when it cannot be understood, which trying again does not solve.
 */
export async function takeMessage(store: Store, body: unknown, came: { direction: "in" | "read"; id: string }): Promise<Taken> {
  const { type, data } = record(body);
  const { id, version, requestId } = record(data);
  const about = { ...came, type: textOf(type), subject: textOf(type === "message.changed" ? requestId : id) };
  try {
    const message = readMessage(body);
    if (message.type === "message.changed") {
      const applied = await changeMessage(store, message.data);
      await noteMessage(store.database, { ...about, subject: message.data.requestId, result: applied ? "applied" : "ignored" });
      return { applied };
    }
    const taken: Taken = isAboutContact(message)
      ? { applied: await takeContact(store, message.data) }
      : await takeSale(store, message.data);
    await noteMessage(store.database, { ...about, version: message.data.version, result: taken.applied ? "applied" : "ignored" });
    return taken;
  } catch (error) {
    if (error instanceof WrongField) {
      const known = typeof version === "number" && Number.isSafeInteger(version) ? version : null;
      await noteMessage(store.database, { ...about, version: known, result: "refused", problem: error.field });
    }
    throw error;
  }
}

/** What a message says of itself, to list it. An object would not become text. */
const textOf = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value) : "");

const isAboutContact = (message: Message): message is Extract<Message, { type: `contact.${string}` }> =>
  message.type === "contact.changed" || message.type === "contact.deleted";
