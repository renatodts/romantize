/** A service that did not do what was asked. Status 0: no answer came. */
export class ServiceError extends Error {
  readonly service: string;
  readonly status: number;
  readonly code: string;

  constructor(service: string, status: number, code = "") {
    // Goes to the log, so it never carries what was sent or answered.
    super(`${service} answered ${status || "nothing"}${code && ` (${code})`}`);
    this.name = "ServiceError";
    this.service = service;
    this.status = status;
    this.code = code;
  }
}

interface Call {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
}

const answerTime = 8000;

/** Calls a service that speaks JSON. */
export async function callService(service: string, url: string, { method = "GET", headers, body }: Call = {}) {
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      method,
      headers: {
        accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(answerTime),
    });
    text = await response.text();
  } catch {
    throw new ServiceError(service, 0);
  }
  const answer = parse(text);
  if (!response.ok) throw new ServiceError(service, response.status, errorCode(answer));
  if (answer === undefined) throw new ServiceError(service, response.status, "not_json");
  return answer;
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** `{ errors: [{ code }] }` at Mercado Pago, `{ name }` at Resend. Only short codes, never a sentence. */
function errorCode(answer: unknown) {
  const { errors, code, name } = record(answer);
  const found = (Array.isArray(errors) ? record(errors[0]).code : undefined) ?? code ?? name;
  return typeof found === "string" && /^\w{1,60}$/.test(found) ? found : "";
}

export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}
