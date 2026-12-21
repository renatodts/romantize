import { Logo } from "../../components/logo";
import { generalQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";

export function Closing() {
  return (
    <section className="close">
      <div className="wrap close-inner">
        <Logo src="/assets/logo.svg" alt="" />
        <h2>Romantize seu dia</h2>
        <p>
          Velas artesanais · 100% vegetais
          <br />
          Feitas à mão em Florianópolis. Enviamos para todo o Brasil.
        </p>
        <WhatsappButton message={generalQuestion}>Falar no WhatsApp</WhatsappButton>{" "}
        <a className="quiet" href="https://instagram.com/romantize.home" rel="noopener noreferrer">
          @romantize.home
        </a>
      </div>
    </section>
  );
}
