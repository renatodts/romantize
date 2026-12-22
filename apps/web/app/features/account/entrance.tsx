import { type ReactNode, useEffect, useState } from "react";
import { useLocation } from "react-router";
import { api } from "../../components/api";
import { AccountForm, FormField } from "./account-form";
import { readAccount, useForm } from "./use-account";
import { afterSignIn, erased, recoverPath } from "./words";

export const passwordHint = "Pelo menos 8 caracteres. Use uma que você não usa em outro lugar.";

/** One narrow column, for the pages that open an account. */
export function Entrance({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="entrance">
      <h1>{title}</h1>
      <noscript>
        <p>Para usar a conta, ligue o JavaScript do navegador.</p>
      </noscript>
      {children}
    </div>
  );
}

/** Where to go once the account is open, and at once for whoever is already signed in. */
function useWayIn() {
  const { search } = useLocation();
  const next = afterSignIn(search);
  useEffect(() => {
    readAccount().then(
      (account) => account && window.location.replace(next),
      () => {},
    );
  }, [next]);
  return { search, go: () => window.location.replace(next) };
}

const ForgotLink = () => (
  <a className="text-link" href={recoverPath}>
    Esqueci a senha
  </a>
);

export function SignInForm({ onDone }: { onDone: () => void }) {
  const form = useForm();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  async function send() {
    if (await form.send(() => api.post("/account/sign-in", { email, password }))) onDone();
  }
  return (
    <AccountForm form={form} onSend={send} action="Entrar" busy="Entrando…" after={<ForgotLink />}>
      <FormField within={form} name="email" label="Email" type="email" autoComplete="username" value={email} onValue={setEmail} />
      <FormField
        within={form}
        name="password"
        label="Senha"
        type="password"
        autoComplete="current-password"
        value={password}
        onValue={setPassword}
      />
    </AccountForm>
  );
}

export function SignInPage() {
  const { search, go } = useWayIn();
  return (
    <Entrance title="Entrar">
      {search === erased && (
        <p role="status">A sua conta foi apagada. Os pedidos continuam abrindo pelos links que você recebeu.</p>
      )}
      <SignInForm onDone={go} />
      <section>
        <h2>Ainda não tem conta?</h2>
        <p>Com ela, os seus pedidos ficam em um só lugar. Comprar sem conta também funciona.</p>
        <a className="button button-line" href={`/conta/criar${search}`}>
          Criar conta
        </a>
      </section>
    </Entrance>
  );
}

export function SignUpPage() {
  const { search, go } = useWayIn();
  const form = useForm();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  async function send() {
    if (await form.send(() => api.post("/account/sign-up", { name, email, password }))) go();
  }
  return (
    <Entrance title="Criar conta">
      <AccountForm
        form={form}
        onSend={send}
        action="Criar conta"
        busy="Criando…"
        help={
          form.code === "email_taken" && (
            <>
              <a className="text-link" href={`/conta/entrar${search}`}>
                Entrar
              </a>{" "}
              <ForgotLink />
            </>
          )
        }
      >
        <FormField within={form} name="name" label="Nome completo" autoComplete="name" value={name} onValue={setName} />
        <FormField within={form} name="email" label="Email" type="email" autoComplete="username" value={email} onValue={setEmail} />
        <FormField
          within={form}
          name="password"
          label="Senha"
          type="password"
          autoComplete="new-password"
          hint={passwordHint}
          value={password}
          onValue={setPassword}
        />
      </AccountForm>
      <p className="account-terms">
        Ao criar a conta, você concorda com os <a href="/termos">Termos</a>. Veja como cuidamos dos seus dados em{" "}
        <a href="/privacidade">Privacidade</a>.
      </p>
      <a className="text-link" href={`/conta/entrar${search}`}>
        Já tenho conta
      </a>
    </Entrance>
  );
}
