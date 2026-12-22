import type { FieldProblem } from "@romantize/core";

/** Reads the fields of a form that came from outside, and collects what is wrong with each one. */
export class Fields {
  readonly problems: Record<string, FieldProblem> = {};

  get valid() {
    return Object.keys(this.problems).length === 0;
  }

  refuse(name: string, problem: FieldProblem) {
    this.problems[name] ??= problem;
  }

  text(name: string, value: unknown, { max, required = false }: { max: number; required?: boolean }) {
    const text = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
    if (required && !text) this.refuse(name, "required");
    if (text.length > max) this.refuse(name, "too_long");
    return text;
  }

  /** Text in paragraphs. Each break between them is one line break. */
  paragraphs(name: string, value: unknown, { max }: { max: number }) {
    const text = typeof value === "string" ? value : "";
    const lines = text.split(/[\r\n]+/).map((line) => line.trim().replace(/\s+/g, " "));
    const result = lines.filter(Boolean).join("\n");
    if (result.length > max) this.refuse(name, "too_long");
    return result;
  }

  /** Empty text is null. Anything `read` cannot understand is refused. */
  parsed<T>(name: string, value: unknown, read: (text: string) => T | null): T | null {
    const text = typeof value === "string" ? value.trim() : "";
    if (!text) return null;
    const result = read(text);
    if (result === null) this.refuse(name, "invalid");
    return result;
  }
}

/** `69,90`, `R$ 1.250` or `70`, in cents. Null for zero, and for `69.90`, which could mean two things. */
export function parsePrice(text: string) {
  const match = /^(?:R\$\s*)?(\d{1,3}(?:\.\d{3})+|\d{1,5})(?:,(\d{1,2}))?$/.exec(text);
  if (!match?.[1]) return null;
  const cents = Number(match[1].replaceAll(".", "")) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents > 0 && cents < 10_000_000 ? cents : null;
}

export const wholeNumber = (min: number, max: number) => (text: string) => {
  if (!/^\d{1,9}$/.test(text)) return null;
  const number = Number(text);
  return number >= min && number <= max ? number : null;
};

export function parseCep(text: string) {
  return /^\d{5}-?\d{3}$/.test(text) ? text.replace("-", "") : null;
}

/** The 44 digits that name an invoice, in groups or not. The last one is worked out from the others. */
export function parseInvoiceKey(text: string) {
  const key = text.replace(/[\s.]/g, "");
  if (!/^\d{44}$/.test(key)) return null;
  let sum = 0;
  for (let i = 0; i < 43; i++) sum += Number(key[42 - i]) * ((i % 8) + 2);
  const rest = sum % 11;
  return Number(key[43]) === (rest < 2 ? 0 : 11 - rest) ? key : null;
}

/** Since July 2026 the first twelve characters of a CNPJ may be letters. */
export function parseCnpj(text: string) {
  const cnpj = text.replace(/[.\-/\s]/g, "").toUpperCase();
  if (!/^[0-9A-Z]{12}\d{2}$/.test(cnpj) || /^(.)\1+$/.test(cnpj)) return null;
  const digit = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i++) {
      const weight = ((length - 1 - i) % 8) + 2;
      sum += (cnpj.charCodeAt(i) - 48) * weight;
    }
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return cnpj.endsWith(`${digit(12)}${digit(13)}`) ? cnpj : null;
}

/** A Brazilian number, with or without the country code, as `55` and digits. */
export function parseWhatsapp(text: string) {
  if (!/^[\d\s()+.-]+$/.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  const local = digits.length > 11 && digits.startsWith("55") ? digits.slice(2) : digits;
  return /^[1-9]\d(?:9\d{8}|[2-5]\d{7})$/.test(local) ? `55${local}` : null;
}

export function parseEmail(text: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) ? text.toLowerCase() : null;
}

const states = "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split(" ");

export function parseState(text: string) {
  return states.find((state) => state === text.toUpperCase()) ?? null;
}
