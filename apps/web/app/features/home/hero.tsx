import { generalQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";

export function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-titulo">
      <div className="hero-media" aria-hidden="true">
        <picture>
          <source media="(max-width: 879px)" srcSet="/assets/hero-atmosphere-tall.jpg" />
          <img
            src="/assets/hero-atmosphere-wide.jpg"
            width="1280"
            height="720"
            alt=""
            fetchPriority="high"
          />
        </picture>
      </div>
      <div className="hero-copy">
        <p className="eyebrow">Romantize Home · Florianópolis</p>
        <h1 id="hero-titulo">
          Não vendemos velas.
          <br />
          Criamos pausas.
        </h1>
        <p className="lede">
          Cada vela Romantize é um convite para desacelerar, um ritual para transformar o cotidiano em
          algo especial.
        </p>
        <div className="actions">
          <WhatsappButton message={generalQuestion}>Falar no WhatsApp</WhatsappButton>
          <a className="text-link" href="#rituais">
            Ver os rituais
          </a>
        </div>
      </div>
    </section>
  );
}
