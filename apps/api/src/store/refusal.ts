import type { FieldProblem } from "@romantize/core";
import { ServiceError } from "./outside.ts";

export type StoreProblem =
  | "not_for_sale"
  | "sold_out"
  | "no_shipping"
  | "price_changed"
  | "no_pickup"
  | "request_reused"
  | "not_found"
  | "not_awaiting"
  | "card_checking"
  | "too_many_cards"
  | "not_cancelable"
  | "signed_out"
  | "not_withdrawable"
  | "not_now"
  | "asked_to_cancel"
  | "has_label"
  | "changed_elsewhere"
  | "refund_over"
  | "not_returned"
  | "no_label"
  | "other_origin"
  | "label_refused"
  | "sale_over"
  | "too_many_waiting"
  | "message_unsure"
  | "message_sent"
  | "crm_waiting"
  | "unavailable";

/** Why something was not done. Inside a transaction, it also undoes it. */
export class Refusal extends Error {
  readonly problem: StoreProblem | "invalid";
  readonly fields: Record<string, FieldProblem> | undefined;

  constructor(problem: StoreProblem | "invalid", fields?: Record<string, FieldProblem>) {
    super(problem);
    this.problem = problem;
    this.fields = fields;
  }
}

/** For the log, what service failed. For the customer, only that something is out of reach. */
export function unavailable(error: unknown): never {
  if (!(error instanceof ServiceError)) throw error;
  console.error(error.message);
  throw new Refusal("unavailable");
}
