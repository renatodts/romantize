import { useContext } from "react";
import { generalQuestion } from "../../components/whatsapp";
import { WhatsappButton, WhatsappNumber } from "../../components/whatsapp-button";
import { instagram } from "../site/site-header";

/** WhatsApp, or Instagram while the store's number is not known. */
export function ContactLink({ className }: { className: string }) {
  if (useContext(WhatsappNumber)) {
    return (
      <WhatsappButton className={className} message={generalQuestion}>
        Falar no WhatsApp
      </WhatsappButton>
    );
  }
  return (
    <a className={className} href={instagram.url} rel="noopener noreferrer">
      Falar no Instagram
    </a>
  );
}
