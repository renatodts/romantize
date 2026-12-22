/** Something that came from superbaileys, was read there, or was sent there. Never what it said. */
export interface IntegrationMessage {
  /** ISO 8601. */
  at: string;
  /** `read`: found by asking what changed. */
  direction: "in" | "read" | "out";
  type: string;
  /** The number of an order, or the id of a contact or a sale there. */
  subject: string;
  version: number | null;
  result: "applied" | "ignored" | "refused" | "sent" | "simulated" | "failed";
  /** The name of a wrong field, or why it was not accepted. */
  problem: string;
}

/** Answer of `GET /api/admin/integration`. */
export interface IntegrationStatus {
  test: boolean;
  /** The secret that checks what comes is set. */
  receives: boolean;
  /** The key that lets superbaileys read the store is set. */
  isRead: boolean;
  sends: "on" | "simulated" | "off";
  feeds: boolean;
  /** Messages to customers leave by the CRM. */
  writes: boolean;
  /** Sales are made and changed in the panel, by the CRM. */
  asks: boolean;
  /** ISO 8601, or null when it never happened. */
  lastIn: string | null;
  lastOut: string | null;
  lastRead: string | null;
  /** Why the last reading failed. Empty when it did not. */
  readProblem: string;
  /** Orders with a change that was not accepted yet. */
  waiting: number;
  /** Orders that are no longer tried, the oldest first, and how many there are. */
  stopped: { number: number; problem: string }[];
  stoppedCount: number;
  contacts: number;
  /** The newest first. */
  messages: IntegrationMessage[];
}

export interface TeamContact {
  /** Its id in superbaileys. */
  id: string;
  name: string;
  /** Digits only, or empty. */
  whatsapp: string;
  email: string;
  test: boolean;
}

/** Answer of `GET /api/admin/contacts?q=&after=`. */
export interface TeamContacts {
  contacts: TeamContact[];
  more: boolean;
}
