import type { Account } from "@romantize/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../../components/api";
import { AccountForm, FormField } from "./account-form";
import { Entrance, passwordHint, SignInForm } from "./entrance";
import { readAccount, useForm } from "./use-account";
import { problemText, recoverPath } from "./words";

/** The pages that the links of emails open, and the ones that send those emails. */

const readToken = () => window.location.hash.slice(1);

export function TestEmailNote() {
  return <p className="account-note">Loja em teste: por enquanto, os emails só chegam à equipe da Romantize.</p>;
}

/** Asks for another confirmation email, and says whether it is on the way. */
function AskAnother({ account }: { account: Account }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [failure, setFailure] = useState<string>();
  async function ask() {
    setState("sending");
    setFailure(undefined);
    try {
      await api.post("/account/confirmation");
      setState("sent");
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "";
      setFailure(
        code === "too_many" ? "Já foram muitos emails hoje. Confira o spam, ou tente amanhã." : problemText(code),
      );
      setState("idle");
    }
  }
  return (
    <>
      {state === "sent" ? (
        <p role="status">Enviamos outro link para {account.email}. Ele vale por 48 horas.</p>
      ) : (
        <button type="button" className="text-link" onClick={ask} disabled={state === "sending"}>
          {state === "sending" ? "Enviando…" : "Enviar outro link"}
        </button>
      )}
      {failure && (
        <p className="account-failure" role="alert">
          {failure}
        </p>
      )}
      {account.test && <TestEmailNote />}
    </>
  );
}

/** What an account misses until its email is confirmed. */
export function UnconfirmedNotice({ account }: { account: Account }) {
  return (
    <section className="account-notice" aria-label="Confirme o seu email">
      <h2>Confirme o seu email</h2>
      <p>
        Mandamos um link para {account.email}. Depois de abrir, as compras feitas sem conta com este email também
        aparecem aqui.
      </p>
      <p>Se você criar uma nova senha antes de confirmar, os endereços e os dados guardados serão apagados.</p>
      <AskAnother account={account} />
    </section>
  );
}

type Confirmation =
  | { state: "working" | "out" }
  | { state: "done"; account: Account }
  | { state: "expired"; account: Account }
  | { state: "failed"; text: string };

export function ConfirmPage() {
  const [view, setView] = useState<Confirmation>({ state: "working" });
  const confirm = useCallback(async () => {
    setView({ state: "working" });
    try {
      const account = await readAccount();
      if (!account) return setView({ state: "out" });
      try {
        const confirmed = await api.post<Account>("/account/confirm", { token: readToken() });
        setView({ state: "done", account: confirmed });
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== "link_expired") throw error;
        setView({ state: "expired", account });
      }
    } catch (error) {
      setView({ state: "failed", text: problemText(error instanceof ApiError ? error.code : "") });
    }
  }, []);
  // Once: in development React runs effects twice.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void confirm();
  }, [confirm]);

  async function change() {
    await api.post("/account/sign-out").catch(() => {});
    void confirm();
  }

  return (
    <Entrance title={view.state === "done" ? "Email confirmado" : "Confirmar o email"}>
      {view.state === "working" && <p role="status">Só um instante.</p>}
      {view.state === "out" && (
        <>
          <p>Entre na conta para confirmar que este email é seu.</p>
          <SignInForm onDone={confirm} />
        </>
      )}
      {view.state === "done" && (
        <>
          <p role="status">
            {view.account.email} está confirmado. As compras feitas com ele aparecem na sua conta, mesmo as feitas sem entrar.
          </p>
          <a className="button" href="/conta">
            Ver os seus pedidos
          </a>
        </>
      )}
      {view.state === "expired" && (
        <>
          <p role="alert">
            Este link não vale mais, ou é de outra conta. A conta aberta agora é {view.account.email}
            {view.account.confirmed && ", com o email já confirmado"}.
          </p>
          {!view.account.confirmed && <AskAnother account={view.account} />}
          <button type="button" className="text-link" onClick={change}>
            Entrar com outra conta
          </button>
        </>
      )}
      {view.state === "failed" && (
        <>
          <p role="alert">{view.text}</p>
          <button type="button" className="button" onClick={confirm}>
            Tentar de novo
          </button>
        </>
      )}
    </Entrance>
  );
}

export function RecoverPage() {
  const form = useForm();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<{ test: boolean }>();
  async function send() {
    const answer = await form.send(() => api.post<{ test: boolean }>("/account/recovery", { email }));
    if (answer) setSent(answer);
  }
  return (
    <Entrance title="Esqueci a senha">
      {sent ? (
        <>
          <p role="status">
            Se {email.trim()} tiver uma conta, um link para criar uma nova senha chega em alguns minutos. Ele vale por 1
            hora. Confira também o spam.
          </p>
          {sent.test && <TestEmailNote />}
          <button type="button" className="text-link" onClick={() => setSent(undefined)}>
            Usar outro email
          </button>
        </>
      ) : (
        <>
          <p>Diga o email da conta. Mandamos um link para criar uma nova senha.</p>
          <AccountForm form={form} onSend={send} action="Enviar o link" busy="Enviando…">
            <FormField within={form} name="email" label="Email" type="email" autoComplete="username" value={email} onValue={setEmail} />
          </AccountForm>
        </>
      )}
      <a className="text-link" href="/conta/entrar">
        Voltar para entrar
      </a>
    </Entrance>
  );
}

export function NewPasswordPage() {
  const form = useForm();
  const [password, setPassword] = useState("");
  async function send() {
    if (await form.send(() => api.post("/account/reset", { token: readToken(), password }))) {
      window.location.replace("/conta");
    }
  }
  return (
    <Entrance title="Nova senha">
      <p>
        A conta sai de todos os aparelhos e abre neste. Se o email dela ainda não foi confirmado, os endereços e os
        dados guardados serão apagados, por segurança. Os pedidos continuam.
      </p>
      <AccountForm
        form={form}
        onSend={send}
        action="Guardar a nova senha"
        busy="Guardando…"
        help={
          form.code === "link_expired" && (
            <a className="text-link" href={recoverPath}>
              Pedir outro link
            </a>
          )
        }
      >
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
    </Entrance>
  );
}
