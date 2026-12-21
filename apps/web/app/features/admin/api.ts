import type { Failure, FieldProblem } from "@romantize/core";

/** An answer that is not what was asked for. `offline` means that no answer came. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, FieldProblem>;

  constructor(status: number, code: string, fields: Record<string, FieldProblem> = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const file = body instanceof Blob;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: file || body === undefined ? {} : { "content-type": "application/json" },
      body: file ? body : body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "offline");
  }
  const answer: unknown = await response.json().catch(() => null);
  if (response.ok) return answer as T;
  // The login answers `{ code }`, and everything else `{ error: { code } }`.
  const error = (answer as Partial<Failure> | null)?.error ?? (answer as { code?: string } | null);
  throw new ApiError(response.status, error?.code ?? "unknown", (error as Partial<Failure["error"]>)?.fields);
}

export const api = {
  get: <T>(path: string) => call<T>("GET", path),
  post: <T>(path: string, body: unknown = {}) => call<T>("POST", path, body),
  put: <T>(path: string, body: unknown) => call<T>("PUT", path, body),
};

/** The page that solves a refused session, or null when the error is something else. */
export function loginPageFor(error: unknown) {
  if (!(error instanceof ApiError)) return null;
  if (error.code === "second_step_setup_required") return "/admin/duas-etapas";
  if (["signed_out", "not_staff", "second_step_required"].includes(error.code)) return "/admin/entrar";
  return null;
}
