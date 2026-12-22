import type { Account } from "@romantize/core";
import { useEffect, useRef, useState } from "react";
import { api } from "../../components/api";
import { tidy } from "../store/checkout";
import { AccountForm, FormField } from "./account-form";
import { AccountPage } from "./account-page";
import { passwordHint } from "./entrance";
import { useForm } from "./use-account";
import { erased } from "./words";

export function DetailsPage() {
  return (
    <AccountPage title="Seus dados">
      {(account, onAccount) => (
        <div className="account-sections">
          <Details account={account} onAccount={onAccount} />
          <ChangePassword email={account.email} />
          <EraseAccount />
        </div>
      )}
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

function ChangePassword({ email }: { email: string }) {
  const form = useForm();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [changed, setChanged] = useState(false);
  async function send() {
    setChanged(false);
    if (!(await form.send(() => api.post("/account/password", { current, password })))) return;
    setCurrent("");
    setPassword("");
    setChanged(true);
  }
  return (
    <section aria-labelledby="password">
      <h2 id="password">Trocar a senha</h2>
      <p>A conta sai dos outros aparelhos e continua aberta neste.</p>
      <AccountForm
        form={form}
        onSend={send}
        action="Trocar a senha"
        busy="Trocando…"
        after={changed && <p role="status">Senha trocada.</p>}
      >
        {/* For the browser to know whose password it keeps. */}
        <input type="hidden" name="username" autoComplete="username" value={email} />
        <FormField
          within={form}
          name="current"
          label="Senha atual"
          type="password"
          autoComplete="current-password"
          value={current}
          onValue={setCurrent}
        />
        <FormField
          within={form}
          name="password"
          label="Nova senha"
          type="password"
          autoComplete="new-password"
          hint={passwordHint}
          value={password}
          onValue={setPassword}
        />
      </AccountForm>
    </section>
  );
}

/** Asks for the password before it erases, and says what goes and what stays. */
function EraseAccount() {
  const [asking, setAsking] = useState(false);
  const start = useRef<HTMLButtonElement>(null);
  function keep() {
    setAsking(false);
    requestAnimationFrame(() => start.current?.focus());
  }
  return (
    <section aria-labelledby="erase">
      <h2 id="erase">Apagar a conta</h2>
      <p>
        Apagamos o seu cadastro, a senha e os endereços guardados. Os pedidos já feitos continuam conosco, com os dados
        da compra, e abrem pelos links que você recebeu.
      </p>
      {asking ? (
        <EraseForm onKeep={keep} />
      ) : (
        <button ref={start} type="button" className="text-link" onClick={() => setAsking(true)}>
          Apagar minha conta
        </button>
      )}
    </section>
  );
}

function EraseForm({ onKeep }: { onKeep: () => void }) {
  const form = useForm();
  const { element, ready } = form;
  const [current, setCurrent] = useState("");
  useEffect(() => {
    if (ready) element.current?.querySelector("input")?.focus();
  }, [ready, element]);
  async function send() {
    if (await form.send(() => api.post("/account/delete", { current }))) {
      window.location.replace(`/conta/entrar${erased}`);
    }
  }
  return (
    <AccountForm
      form={form}
      onSend={send}
      action="Apagar de vez"
      busy="Apagando…"
      after={
        <button type="button" className="text-link" onClick={onKeep}>
          Manter a conta
        </button>
      }
    >
      <FormField
        within={form}
        name="current"
        label="Sua senha"
        type="password"
        autoComplete="current-password"
        hint="Não dá para desfazer."
        value={current}
        onValue={setCurrent}
      />
    </AccountForm>
  );
}
