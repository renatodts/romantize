import type { Account } from "@romantize/core";
import { useState } from "react";
import { api } from "../../components/api";
import { tidy } from "../store/checkout";
import { AccountForm, FormField } from "./account-form";
import { AccountPage } from "./account-page";
import { useForm } from "./use-account";

export function DetailsPage() {
  return (
    <AccountPage title="Seus dados">
      {(account, onAccount) => <Details account={account} onAccount={onAccount} />}
    </AccountPage>
  );
}

function Details({ account, onAccount }: { account: Account; onAccount: (account: Account) => void }) {
  const form = useForm();
  const [person, setPerson] = useState({ name: account.name, whatsapp: account.whatsapp, cpf: account.cpf });
  const [saved, setSaved] = useState(false);
  async function send() {
    setSaved(false);
    const changed = await form.send(() => api.put<Account>("/account/details", person));
    if (!changed) return;
    onAccount(changed);
    setPerson({ name: changed.name, whatsapp: changed.whatsapp, cpf: changed.cpf });
    setSaved(true);
  }
  const field = (name: keyof typeof person) => ({
    within: form,
    name,
    value: person[name],
    onValue(value: string) {
      setSaved(false);
      setPerson((current) => ({ ...current, [name]: value }));
    },
    onBlur: () => setPerson((current) => ({ ...current, [name]: tidy(name, current[name]) })),
  });
  return (
    <section aria-label="Seus dados">
      <p>Eles já vêm preenchidos quando você compra com a conta.</p>
      <AccountForm
        form={form}
        onSend={send}
        action="Guardar os dados"
        busy="Guardando…"
        after={saved && <p role="status">Dados guardados.</p>}
      >
        <FormField label="Nome completo" autoComplete="name" {...field("name")} />
        <FormField label="WhatsApp (opcional)" type="tel" autoComplete="tel-national" className="half" {...field("whatsapp")} />
        <FormField label="CPF (opcional)" inputMode="numeric" autoComplete="off" className="half" {...field("cpf")} />
      </AccountForm>
    </section>
  );
}
