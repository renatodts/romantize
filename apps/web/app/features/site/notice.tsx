import type { ReactNode } from "react";
import { useLocation } from "react-router";
import { instagram } from "./site-header";

interface NoticeProps {
  title: string;
  level?: "h1" | "h2";
  children: ReactNode;
}

/** A page, or part of one, that has a message in place of candles. */
export function Notice({ title, level: Title = "h1", children }: NoticeProps) {
  return (
    <section className="notice">
      <Title>{title}</Title>
      {children}
    </section>
  );
}

export function NotFoundNotice() {
  return (
    <Notice title="Página não encontrada">
      <p>O endereço pode ter mudado, ou a vela saiu do site.</p>
      <a className="button" href="/velas">
        Ver todas as velas
      </a>
    </Notice>
  );
}

/** The catalog could not be read, and the last answer is too old to show. */
export function UnavailableNotice() {
  const { pathname, search } = useLocation();
  return (
    <Notice title="As velas não carregaram">
      <p>Tente de novo em instantes. Se preferir, fale com a gente no Instagram.</p>
      <a className="button" href={pathname + search}>
        Tentar de novo
      </a>
      <a className="text-link" href={instagram.url} rel="noopener noreferrer">
        {instagram.name}
      </a>
    </Notice>
  );
}
