import type { FieldProblem } from "@romantize/core";

/** The ways a save can end, other than a failure of the system. */
export type Outcome<T> =
  | { saved: T }
  | { refused: Record<string, FieldProblem> }
  | { problem: "not_found" | "changed_elsewhere" };
