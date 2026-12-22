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

const answerTime = 20_000;
/** A photo may take long to leave a phone. */
const uploadTime = 120_000;

async function call<T>(method: string, path: string, body?: unknown, extra?: Record<string, string>): Promise<T> {
  const file = body instanceof Blob;
  const waiting = new AbortController();
  const limit = setTimeout(() => waiting.abort(), file ? uploadTime : answerTime);
  let response: Response;
  let text: string;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: { ...(file || body === undefined ? {} : { "content-type": "application/json" }), ...extra },
      body: file ? body : body === undefined ? undefined : JSON.stringify(body),
      signal: waiting.signal,
    });
    text = await response.text();
  } catch {
    throw new ApiError(0, "offline");
  } finally {
    clearTimeout(limit);
  }
  const answer = parse(text);
  if (response.ok) return answer as T;
  // The login answers `{ code }`, and everything else `{ error: { code } }`.
  const error = (answer as Partial<Failure> | null)?.error ?? (answer as { code?: string } | null);
  throw new ApiError(response.status, error?.code ?? "unknown", (error as Partial<Failure["error"]>)?.fields);
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export const api = {
  get: <T>(path: string, headers?: Record<string, string>) => call<T>("GET", path, undefined, headers),
  post: <T>(path: string, body: unknown = {}, headers?: Record<string, string>) => call<T>("POST", path, body, headers),
  delete: <T>(path: string) => call<T>("DELETE", path),
  put: <T>(path: string, body: unknown) => call<T>("PUT", path, body),
};
