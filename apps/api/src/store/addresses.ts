import type { CepAddress } from "@romantize/core";
import { callService, record } from "./outside.ts";

/** Finds the address of a CEP, given as 8 digits. Null when the CEP does not exist. */
export type FindAddress = (cep: string) => Promise<CepAddress | null>;

export function viaCep(base = "https://viacep.com.br"): FindAddress {
  return async (cep) => {
    const answer = record(await callService("ViaCEP", `${base}/ws/${cep}/json/`));
    if (answer.erro) return null;
    const text = (name: string) => (typeof answer[name] === "string" ? answer[name].trim() : "");
    return { street: text("logradouro"), district: text("bairro"), city: text("localidade"), state: text("uf") };
  };
}
