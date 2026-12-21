import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { renderSVG } from "uqr";
import { api } from "./api";
import { SaveError, useSave } from "./save";
import { TextField } from "./text-field";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

/** The password just typed, so the second step does not ask for it again. Gone when the page reloads. */
let typedPassword = "";

function LoginCard({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted p-4">
      <img src="/assets/logo.svg" alt="Romantize" className="h-16" />
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-xl">
            <h1>{title}</h1>
          </CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </main>
  );
}

function LoginForm({ onSubmit, children }: { onSubmit: () => Promise<void>; children: ReactNode }) {
  return (
    // "post" keeps the password out of the address if the form is sent before the page is ready.
    <form
      method="post"
      noValidate
      className="grid gap-5"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void onSubmit();
      }}
    >
      {children}
    </form>
  );
}

export function SignInPage() {
  const navigate = useNavigate();
  const { save, saving, error, clear } = useSave();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [step, setStep] = useState<"password" | "code" | "recovery">("password");
  const [code, setCode] = useState("");

  function goTo(next: typeof step) {
    setStep(next);
    setCode("");
    clear();
  }

  async function sendPassword() {
    const answer = await save(() =>
      api.post<{ twoFactorRedirect?: boolean }>("/auth/sign-in/email", { email: email.trim(), password }),
    );
    if (!answer) return;
    if (answer.twoFactorRedirect) return goTo("code");
    typedPassword = password;
    await navigate("/admin/duas-etapas");
  }

  async function sendCode() {
    const path = step === "code" ? "/auth/two-factor/verify-totp" : "/auth/two-factor/verify-backup-code";
    const value = step === "code" ? code.replace(/\s/g, "") : code.trim();
    if (await save(() => api.post(path, { code: value }))) await navigate("/admin");
  }

  if (step === "password") {
    return (
      <LoginCard title="Entrar no painel">
        <LoginForm onSubmit={sendPassword}>
          <TextField label="Email" type="email" autoComplete="username" value={email} onValue={setEmail} />
          <TextField
            label="Senha"
            type="password"
            autoComplete="current-password"
            value={password}
            onValue={setPassword}
          />
          <SaveError error={error} />
          <Button type="submit" disabled={saving}>
            {saving ? "Entrando…" : "Continuar"}
          </Button>
        </LoginForm>
      </LoginCard>
    );
  }

  const recovery = step === "recovery";
  return (
    <LoginCard
      title={recovery ? "Código de recuperação" : "Código do aplicativo"}
      description={
        recovery
          ? "Digite um dos códigos que você guardou. Cada um funciona uma vez."
          : "Abra o aplicativo de autenticação no celular e digite os 6 números."
      }
    >
      <LoginForm onSubmit={sendCode}>
        <TextField
          key={step}
          label="Código"
          autoFocus
          autoComplete={recovery ? "off" : "one-time-code"}
          inputMode={recovery ? "text" : "numeric"}
          value={code}
          onValue={setCode}
        />
        <SaveError error={error} />
        <Button type="submit" disabled={saving}>
          {saving ? "Conferindo…" : "Entrar"}
        </Button>
        <div className="flex flex-wrap justify-between gap-2">
          <Button type="button" variant="link" className="px-0" onClick={() => goTo("password")}>
            Voltar
          </Button>
          <Button type="button" variant="link" className="px-0" onClick={() => goTo(recovery ? "code" : "recovery")}>
            {recovery ? "Usar o aplicativo" : "Estou sem o celular"}
          </Button>
        </div>
      </LoginForm>
    </LoginCard>
  );
}

export function InvitePage() {
  const navigate = useNavigate();
  const { save, saving, error, problem } = useSave();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");

  async function accept() {
    const token = window.location.hash.slice(1);
    const done = await save(async () => {
      const { email } = await api.post<{ email: string }>("/staff-invite", { token, name, password });
      await api.post("/auth/sign-in/email", { email, password });
      return true;
    });
    if (!done) return;
    typedPassword = password;
    await navigate("/admin/duas-etapas", { replace: true });
  }

  return (
    <LoginCard title="Boas-vindas ao painel" description="Escolha como a equipe vai ver você e crie uma senha.">
      <LoginForm onSubmit={accept}>
        <TextField label="Seu nome" autoComplete="name" value={name} onValue={setName} problem={problem("name")} />
        <TextField
          label="Senha"
          type="password"
          autoComplete="new-password"
          hint="Pelo menos 8 caracteres. Use uma que você não usa em outro lugar."
          value={password}
          onValue={setPassword}
          problem={problem("password")}
        />
        <SaveError error={error} />
        <Button type="submit" disabled={saving}>
          {saving ? "Criando…" : "Criar acesso"}
        </Button>
      </LoginForm>
    </LoginCard>
  );
}

interface Setup {
  totpURI: string;
  backupCodes: string[];
}

/** Connects the authenticator app. The panel opens only after this. */
export function SecondStepPage() {
  const navigate = useNavigate();
  const { save, saving, error } = useSave();
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<Setup>();
  const [confirmed, setConfirmed] = useState(false);
  const [code, setCode] = useState("");

  async function begin(value: string) {
    const next = await save(() => api.post<Setup>("/auth/two-factor/enable", { password: value }));
    typedPassword = "";
    if (next) setSetup(next);
  }

  // Only when the page opens.
  useEffect(() => {
    if (typedPassword) void begin(typedPassword);
  }, []);

  async function confirm() {
    const done = await save(() => api.post("/auth/two-factor/verify-totp", { code: code.replace(/\s/g, "") }));
    if (done) setConfirmed(true);
  }

  if (setup && confirmed) {
    return (
      <LoginCard
        title="Guarde estes códigos"
        description="Se você ficar sem o celular, cada um deles abre o painel uma vez. Eles não aparecem de novo."
      >
        <ul className="grid grid-cols-2 gap-2 rounded-md border bg-muted p-4 text-center font-mono text-sm">
          {setup.backupCodes.map((backup) => (
            <li key={backup}>{backup}</li>
          ))}
        </ul>
        <Button className="mt-5 w-full" onClick={() => navigate("/admin", { replace: true })}>
          Já guardei, abrir o painel
        </Button>
      </LoginCard>
    );
  }

  if (setup) {
    const key = new URL(setup.totpURI).searchParams.get("secret") ?? "";
    return (
      <LoginCard
        title="Conecte o celular"
        description="Leia o código com um aplicativo de autenticação, como Google Authenticator, 1Password ou Senhas da Apple."
      >
        <div
          role="img"
          aria-label="Código QR para o aplicativo de autenticação"
          className="mx-auto mb-4 size-48 rounded-md bg-white p-2"
          // The library draws only squares from the text it receives.
          dangerouslySetInnerHTML={{ __html: renderSVG(setup.totpURI) }}
        />
        <p className="mb-5 text-center text-xs text-muted-foreground">
          Sem câmera? Digite esta chave no aplicativo:
          <code className="mt-1 block text-foreground break-all select-all">{key.match(/.{1,4}/g)?.join(" ")}</code>
        </p>
        <LoginForm onSubmit={confirm}>
          <TextField
            label="Os 6 números que o aplicativo mostra"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onValue={setCode}
          />
          <SaveError error={error} />
          <Button type="submit" disabled={saving}>
            {saving ? "Conferindo…" : "Confirmar"}
          </Button>
        </LoginForm>
      </LoginCard>
    );
  }

  return (
    <LoginCard title="Proteja a sua entrada" description="Digite a sua senha para conectar o celular.">
      <LoginForm onSubmit={() => begin(password)}>
        <TextField
          label="Senha"
          type="password"
          autoComplete="current-password"
          value={password}
          onValue={setPassword}
        />
        <SaveError error={error} />
        <Button type="submit" disabled={saving}>
          {saving ? "Abrindo…" : "Continuar"}
        </Button>
        <Button variant="link" asChild>
          <Link to="/admin/entrar">Entrar com outra conta</Link>
        </Button>
      </LoginForm>
    </LoginCard>
  );
}
