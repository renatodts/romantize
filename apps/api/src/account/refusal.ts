import type { FieldProblem } from "@romantize/core";

export const accountStatuses = {
  invalid: 400,
  signed_out: 401,
  wrong_login: 401,
  wrong_password: 403,
  email_taken: 409,
  not_found: 404,
  too_many_addresses: 409,
  link_expired: 410,
  too_many: 429,
} as const;

/** Why something was not done with an account. Inside a transaction, it also undoes it. */
export class AccountRefusal extends Error {
  readonly problem: keyof typeof accountStatuses;
  readonly fields: Record<string, FieldProblem> | undefined;

  constructor(problem: keyof typeof accountStatuses, fields?: Record<string, FieldProblem>) {
    super(problem);
    this.problem = problem;
    this.fields = fields;
  }
}
