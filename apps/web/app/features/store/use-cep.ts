import type { Address, CepAddress } from "@romantize/core";
import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from "react";
import { api } from "../../components/api";
import { clearAddress, emptyAddress, fillAddress, wholeCep } from "./checkout";
import { codeOf } from "./use-shipping";

/** Fills in the address of the CEP that was typed. `onFill` comes after it did. */
export function useCep<T extends Address>(form: T, setForm: Dispatch<SetStateAction<T>>, onFill: () => void) {
  const [cepNote, setCepNote] = useState<string>();
  const cep = wholeCep(form.cep);
  /** The address fields the customer typed since the CEP is this one. */
  const typed = useRef(new Set<string>());
  /** What the last CEP filled in, which does not hold for another one. */
  const filled = useRef<CepAddress | null>(null);

  // A new CEP brings its address. An answer about an older one is dropped.
  const latest = useRef<string | null>(null);
  async function readAddress(of: string) {
    const asked = typed.current;
    // Another CEP or a saved address came meanwhile.
    const isOld = () => typed.current !== asked;
    try {
      const address = await api.get<CepAddress>(`/cep/${of}`);
      if (isOld()) return;
      filled.current = address;
      setForm((current) => fillAddress(current, address, asked));
      onFill();
    } catch (error) {
      if (isOld()) return;
      setCepNote(
        codeOf(error) === "not_found"
          ? "Não achamos este CEP. Confira os números."
          : "Não conseguimos buscar o endereço. Preencha os campos abaixo.",
      );
    }
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: only another CEP asks again
  useEffect(() => {
    if (cep === latest.current) return;
    latest.current = cep;
    typed.current = new Set();
    const old = filled.current;
    filled.current = null;
    if (old) setForm((current) => clearAddress(current, old));
    setCepNote(undefined);
    if (cep) void readAddress(cep);
  }, [cep]);

  /** Puts a whole address in the form as it is, without asking for the one of its CEP. */
  function putAddress({ cep: whole, street, number, complement, district, city, state }: Address = emptyAddress) {
    latest.current = wholeCep(whole);
    typed.current = new Set();
    filled.current = null;
    setCepNote(undefined);
    setForm((current) => ({ ...current, cep: whole, street, number, complement, district, city, state }));
  }

  return { cep, cepNote, putAddress, markTyped: (name: string) => typed.current.add(name) };
}
