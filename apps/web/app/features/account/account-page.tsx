import type { Account } from "@romantize/core";
import { type ReactNode, useEffect, useState } from "react";
import { useLocation, useOutletContext } from "react-router";
import { api } from "../../components/api";
import type { SiteCatalog } from "../site/catalog-reader";
import { Notice, UnavailableNotice } from "../site/notice";
import { SitePage } from "../site/site-page";
import { useAccount } from "./use-account";

/** The header and footer around every page of the account, and what to say while there are no accounts. */
export function AccountFrame({ site, children }: { site: SiteCatalog; children: ReactNode }) {
  return (
    <SitePage site={site} isPurchase>
      {site.store?.accounts ? children : site.store ? <ClosedNotice /> : <UnavailableNotice />}
    </SitePage>
  );
}

function ClosedNotice() {
  return (
    <Notice title="A conta está fora do ar">
      <p>Você pode comprar sem conta. Os pedidos já feitos abrem pelo link que você recebeu.</p>
      <a className="button" href="/velas">
        Ver todas as velas
      </a>
    </Notice>
  );
}

export const useSite = () => useOutletContext<SiteCatalog>();

interface AccountPageProps {
  title: string;
  children: (account: Account, onAccount: (account: Account) => void) => ReactNode;
}

const pages = [
  { path: "/conta", name: "Pedidos" },
  { path: "/conta/enderecos", name: "Endereços" },
  { path: "/conta/dados", name: "Dados" },
];

/** A page for whoever is signed in. Anyone else is taken to sign in. */
export function AccountPage({ title, children }: AccountPageProps) {
  const { view, read, setAccount } = useAccount();
  const pathname = useLocation().pathname.replace(/\/+$/, "");
  const out = view.state === "out";
  useEffect(() => {
    if (out) window.location.replace("/conta/entrar");
  }, [out]);

  if (view.state === "offline") {
    return (
      <Notice title="A conta não carregou">
        <p>Confira a internet e tente de novo.</p>
        <button type="button" className="button" onClick={read}>
          Tentar de novo
        </button>
      </Notice>
    );
  }
  if (view.state !== "in") {
    return (
      <Notice title="Abrindo a sua conta">
        <p role="status">Só um instante.</p>
        <noscript>
          <p>Para usar a conta, ligue o JavaScript do navegador.</p>
        </noscript>
      </Notice>
    );
  }
  return (
    <div className="account">
      <header>
        <p>{view.account.email}</p>
        <h1>{title}</h1>
        <nav aria-label="Conta">
          {pages.map(({ path, name }) => (
            <a key={path} href={path} aria-current={path === pathname ? "page" : undefined}>
              {name}
            </a>
          ))}
          <SignOut />
        </nav>
      </header>
      {children(view.account, setAccount)}
    </div>
  );
}

function SignOut() {
  const [failed, setFailed] = useState(false);
  async function leave() {
    setFailed(false);
    try {
      await api.post("/account/sign-out");
      window.location.replace("/conta/entrar");
    } catch {
      setFailed(true);
    }
  }
  return (
    <>
      <button type="button" className="text-link" onClick={leave}>
        Sair
      </button>
      {failed && (
        <p className="account-failure" role="alert">
          Você ainda não saiu. Confira a internet e tente de novo.
        </p>
      )}
    </>
  );
}
