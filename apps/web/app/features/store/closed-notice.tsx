import { generalQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import { Notice } from "../site/notice";

/** In place of the bag and the checkout while the site does not sell. */
export function ClosedNotice() {
  return (
    <Notice title="A venda pelo site está fechada">
      <p>Escolha uma vela e peça pelo WhatsApp.</p>
      <a className="button" href="/velas">
        Ver todas as velas
      </a>
      <WhatsappButton className="text-link" message={generalQuestion}>
        Falar no WhatsApp
      </WhatsappButton>
    </Notice>
  );
}
