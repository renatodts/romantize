import { useEffect, useState } from "react";
import { Logo } from "../../components/logo";
import { generalQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";

interface SiteHeaderProps {
  natal: boolean;
  rituals: boolean;
}

export function SiteHeader({ natal, rituals }: SiteHeaderProps) {
  const scrolled = useScrolled();
  return (
    <header className={scrolled ? "site-header is-scrolled" : "site-header"}>
      <div className="header-inner">
        <a className="brand" href="#topo">
          <Logo src="/assets/logo.svg" />
        </a>
        <nav className="header-nav" aria-label="Principal">
          {natal && (
            <a className="nav-link" href="#natal">
              Natal
            </a>
          )}
          {rituals && (
            <a className="nav-link" href="#rituais">
              Rituais
            </a>
          )}
          <WhatsappButton small message={generalQuestion}>
            WhatsApp
          </WhatsappButton>
        </nav>
      </div>
    </header>
  );
}

function useScrolled() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const sync = () => setScrolled(window.scrollY > 8);
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    return () => window.removeEventListener("scroll", sync);
  }, []);
  return scrolled;
}
