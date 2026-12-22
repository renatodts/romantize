import type { Account, FieldProblem } from "@romantize/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../../components/api";
import { fieldText, problemText } from "./words";

export const readAccount = () => api.get<Account | null>("/account");

export type AccountView = { state: "loading" | "out" | "offline" } | { state: "in"; account: Account };

/** Who is signed in. `offline` when it could not be found out. */
export function useAccount() {
  const [view, setView] = useState<AccountView>({ state: "loading" });
  const read = useCallback(async () => {
    try {
      const account = await readAccount();
      setView(account ? { state: "in", account } : { state: "out" });
    } catch {
      setView({ state: "offline" });
    }
  }, []);
  useEffect(() => void read(), [read]);
  return { view, read, setAccount: (account: Account) => setView({ state: "in", account }) };
}

/** Sends a form of the account, and keeps what went wrong for the page to show. */
export function useForm() {
  const element = useRef<HTMLFormElement>(null);
  const [sending, setSending] = useState(false);
  const [code, setCode] = useState<string>();
  const [problems, setProblems] = useState<Record<string, FieldProblem>>({});
  const [refusals, setRefusals] = useState(0);
  // The first field to correct, or else what went wrong. Both exist only after the page is drawn again.
  useEffect(() => {
    if (refusals) element.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')?.focus();
  }, [refusals]);
  // What is typed before the page is ready would be lost, so the fields open only then.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  /** What was answered, or undefined when it was refused. */
  async function send<T>(work: () => Promise<T>): Promise<T | undefined> {
    setSending(true);
    setCode(undefined);
    setProblems({});
    try {
      return await work();
    } catch (error) {
      const refused = error instanceof ApiError ? error : new ApiError(0, "unknown");
      if (refused.code === "signed_out") window.location.replace("/conta/entrar");
      setCode(refused.code);
      setProblems(refused.fields);
      setRefusals((count) => count + 1);
      return undefined;
    } finally {
      setSending(false);
    }
  }

  return {
    element,
    ready,
    sending,
    code,
    failure: code && problemText(code),
    send,
    /** The problem of a field, and how it goes away when the field changes. */
    problem: (field: string) => fieldText(field, problems[field]),
    clear: (field: string) => setProblems(({ [field]: _, ...rest }) => rest),
  };
}

export type Form = ReturnType<typeof useForm>;
